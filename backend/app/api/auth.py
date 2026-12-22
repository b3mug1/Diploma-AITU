"""Authentication and administrator-managed accounts (no public registration)."""

import ipaddress
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.common import _commit_or_conflict, _literal_contains
from app.api.schemas import (
    IssuedAccounts,
    Login,
    PasswordChange,
    PasswordReset,
    StudentAccountsRequest,
    TokenRead,
    UserCreate,
    UserRead,
)
from app.core.config import SESSION_HOURS
from app.core.security import (
    admin_user,
    bearer,
    current_user,
    hash_password,
    login_limiter,
    token_digest,
    verify_password,
)
from app.db.database import get_db
from app.db.models import AuthSession, Role, Student, User
from app.services.activity import record_event

router = APIRouter(tags=["auth"])
# Equal-cost verification for unknown accounts, without storing a real password.
DUMMY_HASH = hash_password(secrets.token_urlsafe(32))


_TRUSTED_PROXY_NETWORKS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("::1/128"),
)


def _client_ip(request: Request) -> str:
    peer = request.client.host if request.client else "unknown"
    try:
        peer_addr = ipaddress.ip_address(peer)
        is_trusted_proxy = any(peer_addr in net for net in _TRUSTED_PROXY_NETWORKS)
    except ValueError:
        is_trusted_proxy = False
    if is_trusted_proxy:
        forwarded = request.headers.get("x-real-ip")
        if forwarded:
            return forwarded.strip()
    return peer


@router.post("/auth/login", response_model=TokenRead)
def login(payload: Login, request: Request, response: Response, db: Session = Depends(get_db)):
    username = payload.username.lower()
    user_key = f"login:user:{username}"
    ip_key = f"login:ip:{_client_ip(request)}"
    login_limiter.check(user_key)
    login_limiter.check(ip_key)

    user = db.scalar(select(User).where(User.username == username))
    valid = verify_password(payload.password, user.password_hash if user else DUMMY_HASH)
    if not valid or not user or not user.is_active:
        login_limiter.record_failure(user_key)
        login_limiter.record_failure(ip_key)
        raise HTTPException(401, "Invalid credentials.", headers={"WWW-Authenticate": "Bearer"})
    login_limiter.reset(user_key)
    login_limiter.reset(ip_key)
    now = datetime.now(timezone.utc)
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= now))
    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(hours=SESSION_HOURS)
    db.add(AuthSession(token_hash=token_digest(token), user_id=user.id, expires_at=expires_at))
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return TokenRead(access_token=token, expires_at=expires_at)


@router.post("/auth/logout", status_code=204)
def logout(
    user: User = Depends(current_user),
    credentials=Depends(bearer),
    db: Session = Depends(get_db),
):
    db.execute(
        delete(AuthSession).where(AuthSession.token_hash == token_digest(credentials.credentials))
    )
    db.commit()


@router.get("/auth/me", response_model=UserRead)
def me(user: User = Depends(current_user)):
    return user


@router.post("/auth/change-password", status_code=204)
def change_password(
    payload: PasswordChange,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    pw_key = f"change_pw:user:{user.id}"
    login_limiter.check(pw_key)
    if not verify_password(payload.current_password, user.password_hash):
        login_limiter.record_failure(pw_key)
        raise HTTPException(400, "Current password is incorrect.")
    login_limiter.reset(pw_key)
    if verify_password(payload.new_password, user.password_hash):
        raise HTTPException(400, "New password must differ from the current password.")
    user.password_hash = hash_password(payload.new_password)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    record_event(db, user, "user.password_changed", "user", user.id)
    db.commit()


@router.post(
    "/users",
    response_model=UserRead,
    status_code=201,
)
def create_user(
    payload: UserCreate, admin: User = Depends(admin_user), db: Session = Depends(get_db)
):
    if payload.student_id is not None and not db.get(Student, payload.student_id):
        raise HTTPException(404, "Student not found.")
    user = User(
        username=payload.username.lower(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        student_id=payload.student_id,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Username or student account already exists.") from exc
    record_event(db, admin, "user.created", "user", user.id)
    _commit_or_conflict(db, "Username or student account already exists.")
    db.refresh(user)
    return user


# Password hashing is deliberately slow, so one request handles a limited batch.
ACCOUNT_BATCH = 25


def _free_username(db: Session, student: Student) -> str:
    base = re.sub(r"[^a-z0-9_.-]", "", student.student_code.lower())[:48] or "student"
    username, suffix = base, student.id
    while db.scalar(select(User.id).where(User.username == username)):
        username, suffix = f"{base}.{suffix}", suffix + 1
    return username


@router.post("/users/student-accounts", response_model=IssuedAccounts, status_code=201)
def create_student_accounts(
    payload: StudentAccountsRequest,
    response: Response,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    """Create accounts, with random passwords, for students who have none yet."""
    missing = select(Student).where(
        Student.id > payload.after_id,
        ~select(User.id).where(User.student_id == Student.id).exists(),
    )
    issued = []
    for student in db.scalars(missing.order_by(Student.id).limit(ACCOUNT_BATCH)).all():
        password = secrets.token_urlsafe(9)
        user = User(
            username=_free_username(db, student),
            password_hash=hash_password(password),
            role=Role.STUDENT,
            student_id=student.id,
        )
        db.add(user)
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(409, "Username or student account already exists.") from exc
        record_event(db, admin, "user.created", "user", user.id)
        issued.append(
            {
                "student_code": student.student_code,
                "full_name": student.full_name,
                "username": user.username,
                "password": password,
            }
        )
    _commit_or_conflict(db, "Username or student account already exists.")
    remaining = db.scalar(select(func.count()).select_from(missing.subquery()))
    response.headers["Cache-Control"] = "no-store"
    return {"accounts": issued, "remaining": remaining}


@router.get(
    "/users",
    summary="List users with search and filters",
    response_model=list[UserRead],
    dependencies=[Depends(admin_user)],
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Administrator access required"},
    },
)
def users(
    q: str | None = Query(default=None, max_length=64),
    role: Role | None = None,
    is_active: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    statement = select(User).order_by(User.id)
    if q:
        statement = statement.where(User.username.ilike(f"%{_literal_contains(q)}%", escape="\\"))
    if role is not None:
        statement = statement.where(User.role == role)
    if is_active is not None:
        statement = statement.where(User.is_active.is_(is_active))
    return list(db.scalars(statement.offset(offset).limit(limit)))


@router.post("/users/{user_id}/deactivate", response_model=UserRead)
def deactivate(user_id: int, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    if admin.id == user_id:
        raise HTTPException(409, "Cannot deactivate your own administrator account.")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    if user.is_active:
        user.is_active = False
        db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
        record_event(db, admin, "user.deactivated", "user", user_id)
        db.commit()
    return user


@router.post("/users/{user_id}/activate", response_model=UserRead)
def activate(user_id: int, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    if not user.is_active:
        user.is_active = True
        record_event(db, admin, "user.activated", "user", user_id)
        db.commit()
    return user


@router.post("/users/{user_id}/reset-password", status_code=204)
def reset_password(
    user_id: int,
    payload: PasswordReset,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(409, "Change your own password with the current password.")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    if verify_password(payload.new_password, user.password_hash):
        raise HTTPException(400, "New password must differ from the current password.")
    user.password_hash = hash_password(payload.new_password)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
    record_event(db, admin, "user.password_reset", "user", user_id)
    db.commit()
