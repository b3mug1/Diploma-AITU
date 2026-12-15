"""Environment-based application settings."""

import datetime
import os

from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./locker_management.db")
API_PREFIX = os.getenv("API_PREFIX", "/api/v1").rstrip("/")
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]


def parse_month_day(value: str) -> tuple[int, int]:
    """Reads MM-DD (a real day in any year, so not 02-29)."""
    parts = value.strip().split("-")
    if len(parts) != 2 or not all(part.isdigit() and len(part) == 2 for part in parts):
        raise ValueError("ACADEMIC_YEAR_END must look like MM-DD, for example 06-30")
    month, day = int(parts[0]), int(parts[1])
    try:
        datetime.date(2001, month, day)
    except ValueError as error:
        raise ValueError("ACADEMIC_YEAR_END must be a real month and day") from error
    return month, day


# The last day of the academic year: assignments last until then.
ACADEMIC_YEAR_END = parse_month_day(os.getenv("ACADEMIC_YEAR_END", "06-30"))

SESSION_HOURS = int(os.getenv("SESSION_HOURS", "8"))
if not 1 <= SESSION_HOURS <= 168:
    raise ValueError("SESSION_HOURS must be between 1 and 168")

LOGIN_RATE_LIMIT_ATTEMPTS = int(os.getenv("LOGIN_RATE_LIMIT_ATTEMPTS", "5"))
LOGIN_RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60"))
ENABLE_DOCS = os.getenv("ENABLE_DOCS", "true").strip().lower() in ("1", "true", "yes", "on")
