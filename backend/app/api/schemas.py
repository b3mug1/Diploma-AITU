"""API request and response schemas."""

from datetime import date, datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

from app.db.models import BenefitCategory, LockerStatus, LockerType, RepairStatus, Role
from app.services.terms import academic_year_end


class RegistryInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    @field_validator("*", check_fields=False)
    @classmethod
    def reject_null_bytes(cls, value):
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("NUL characters are not allowed")
        return value


class StudentCreate(RegistryInput):
    model_config = ConfigDict(str_strip_whitespace=True)
    student_code: str = Field(min_length=1, max_length=64)
    full_name: str = Field(min_length=1, max_length=200)
    benefit_category: BenefitCategory | None = None
    gpa: float | None = Field(default=None, ge=0, le=4)
    is_activist: bool = False


class StudentRead(StudentCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime


class LockerCreate(RegistryInput):
    model_config = ConfigDict(str_strip_whitespace=True)
    locker_number: str = Field(min_length=1, max_length=64)
    location: str | None = Field(default=None, max_length=200)
    block: str | None = Field(default=None, min_length=1, max_length=64)
    floor: int | None = Field(default=None, ge=-5, le=100)
    locker_type: LockerType | None = None

    @model_validator(mode="after")
    def complete_location(self):
        location_fields = (self.block, self.floor, self.locker_type)
        if any(value is not None for value in location_fields) and any(
            value is None for value in location_fields
        ):
            raise ValueError("Block, floor, and locker type must be provided together.")
        return self


class LockerStatusUpdate(BaseModel):
    status: LockerStatus


class LockerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    locker_number: str
    location: str | None
    block: str | None
    floor: int | None
    locker_type: LockerType | None
    status: LockerStatus
    created_at: datetime


class AssignmentCreate(BaseModel):
    student_id: int = Field(gt=0)
    locker_id: int = Field(gt=0)


class AssignmentBulkEnd(BaseModel):
    assignment_ids: list[int] | None = Field(default=None, min_length=1, max_length=500)
    all_active: bool = False

    @field_validator("assignment_ids")
    @classmethod
    def unique_positive_ids(cls, values: list[int] | None) -> list[int] | None:
        if values is None:
            return values
        if any(value <= 0 for value in values):
            raise ValueError("Assignment IDs must be positive.")
        if len(values) != len(set(values)):
            raise ValueError("Assignment IDs must be unique.")
        return values

    @model_validator(mode="after")
    def select_bulk_mode(self):
        if self.all_active == (self.assignment_ids is not None):
            raise ValueError("Provide assignment_ids or set all_active=true.")
        return self


class AssignmentTransfer(BaseModel):
    target_locker_id: int = Field(gt=0)


class AssignmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    locker_id: int
    started_at: datetime
    ended_at: datetime | None

    @computed_field
    @property
    def due_date(self) -> date | None:
        """The end of the academic year for an active assignment, empty once it has ended."""
        if self.ended_at is not None:
            return None
        return academic_year_end(self.started_at.date())


class Login(BaseModel):
    username: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=1, max_length=128)


class StudentAccountsRequest(BaseModel):
    after_id: int = Field(default=0, ge=0)


class IssuedAccount(BaseModel):
    """Shown once, right after creation: only the password hash is stored."""

    student_code: str
    full_name: str
    username: str
    password: str


class IssuedAccounts(BaseModel):
    accounts: list[IssuedAccount]
    remaining: int


class UserCreate(Login):
    password: str = Field(min_length=12, max_length=128)
    role: Role
    student_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def linked_student(self):
        if (self.role == Role.STUDENT) != (self.student_id is not None):
            raise ValueError("Only student accounts must have a student_id")
        return self


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class PasswordReset(BaseModel):
    new_password: str = Field(min_length=12, max_length=128)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    role: Role
    student_id: int | None
    is_active: bool


class TokenRead(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime


class RepairCreate(BaseModel):
    locker_id: int = Field(gt=0)
    description: str = Field(min_length=5, max_length=2000)

    @field_validator("description")
    @classmethod
    def trim_description(cls, value):
        if len(value.strip()) < 5:
            raise ValueError("Provide a meaningful description")
        return value.strip()


class RepairAssign(BaseModel):
    technician_id: int = Field(gt=0)


class RepairTransition(BaseModel):
    status: RepairStatus
    resolution: str | None = Field(default=None, max_length=2000)


class RepairRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    locker_id: int
    reporter_id: int
    technician_id: int | None
    description: str
    status: RepairStatus
    resolution: str | None
    created_at: datetime
    updated_at: datetime
    closed_at: datetime | None
    confirmed_at: datetime | None
    reopen_comment: str | None
    feedback_until: datetime | None


class RepairFeedback(RegistryInput):
    fixed: bool
    comment: str | None = Field(default=None, min_length=5, max_length=1000)

    @model_validator(mode="after")
    def explain_remaining_problem(self):
        if not self.fixed and self.comment is None:
            raise ValueError("Describe what is still wrong.")
        return self


class ProfileRead(BaseModel):
    username: str
    student_code: str
    full_name: str


class CorrectionRequest(RegistryInput):
    message: str = Field(min_length=5, max_length=300)

    @field_validator("message", mode="before")
    @classmethod
    def single_line(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    message: str
    created_at: datetime
    read_at: datetime | None


class UnreadCount(BaseModel):
    count: int


class AuditEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_id: int | None
    actor_username: str
    action: str
    entity_type: str
    entity_id: int
    occurred_at: datetime
    before: dict | None
    after: dict | None


class StatusCount(BaseModel):
    status: str
    count: int


class AdminReport(BaseModel):
    generated_at: datetime
    lockers_total: int
    lockers_by_status: list[StatusCount]
    assignments_active: int
    assignments_total: int
    students_total: int
    occupancy_rate_percent: float


class MonthTrend(BaseModel):
    month: str
    assignments_started: int
    assignments_ended: int
    repairs_opened: int


class TrendReport(BaseModel):
    generated_at: datetime
    months: list[MonthTrend]
    repairs_resolved: int
    average_repair_days: float | None


class RepairReport(BaseModel):
    generated_at: datetime
    repairs_by_status: list[StatusCount]


class RegistryUpdate(RegistryInput):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    @model_validator(mode="after")
    def nonempty_nonnull(self):
        changes = self.model_dump(exclude_unset=True)
        if not changes:
            raise ValueError("Provide at least one field to update")
        nullable_fields = {"location", "block", "floor", "locker_type", "benefit_category", "gpa"}
        if any(value is None for key, value in changes.items() if key not in nullable_fields):
            raise ValueError("Required registry fields cannot be null")
        return self


class StudentUpdate(RegistryUpdate):
    student_code: str | None = Field(default=None, min_length=1, max_length=64)
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    benefit_category: BenefitCategory | None = None
    gpa: float | None = Field(default=None, ge=0, le=4)
    is_activist: bool | None = None


class LockerUpdate(RegistryUpdate):
    locker_number: str | None = Field(default=None, min_length=1, max_length=64)
    location: str | None = Field(default=None, max_length=200)
    block: str | None = Field(default=None, min_length=1, max_length=64)
    floor: int | None = Field(default=None, ge=-5, le=100)
    locker_type: LockerType | None = None


class AllocationProposal(BaseModel):
    student_id: int
    student_code: str
    full_name: str
    priority: int = Field(ge=1, le=4)
    reason: str
    locker_id: int
    locker_number: str


class AllocationPreview(BaseModel):
    gpa_threshold: float
    free_places: int
    waiting_students: int
    unplaced_students: int
    proposals: list[AllocationProposal]


class AllocationItem(BaseModel):
    student_id: int = Field(gt=0)
    locker_id: int = Field(gt=0)


class AllocationConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AllocationItem] = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def one_locker_per_student(self):
        students = [item.student_id for item in self.items]
        if len(students) != len(set(students)):
            raise ValueError("Each student can appear only once")
        return self
