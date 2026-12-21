"""FastAPI application entry point."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.allocations import router as allocation_router
from app.api.assignments import router as assignment_router
from app.api.auth import router as auth_router
from app.api.exports import router as exports_router
from app.api.health import router as health_router
from app.api.insights import router as insights_router
from app.api.lockers import router as locker_router
from app.api.profile import router as profile_router
from app.api.registry_imports import router as import_router
from app.api.repairs import router as repair_router
from app.api.students import router as student_router
from app.core.config import API_PREFIX, ENABLE_DOCS, FRONTEND_ORIGINS

app = FastAPI(
    title="Locker Management System API",
    description="Locker registries with admin editing, atomic CSV imports, audit and repair operations.",
    version="0.3.0",
    docs_url="/docs" if ENABLE_DOCS else None,
    redoc_url="/redoc" if ENABLE_DOCS else None,
    openapi_url="/openapi.json" if ENABLE_DOCS else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["X-Total-Count"],
)

app.include_router(exports_router, prefix=API_PREFIX)
app.include_router(health_router, prefix=API_PREFIX)
app.include_router(student_router, prefix=API_PREFIX)
app.include_router(locker_router, prefix=API_PREFIX)
app.include_router(assignment_router, prefix=API_PREFIX)
app.include_router(allocation_router, prefix=API_PREFIX)
app.include_router(auth_router, prefix=API_PREFIX)
app.include_router(profile_router, prefix=API_PREFIX)
app.include_router(repair_router, prefix=API_PREFIX)
app.include_router(insights_router, prefix=API_PREFIX)
app.include_router(import_router, prefix=API_PREFIX)
