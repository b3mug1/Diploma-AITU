# Database

PostgreSQL in Docker Compose and production, SQLite for local development. The schema lives in `backend/app/db/models.py`; changes go through hand-written Alembic migrations in `backend/alembic/versions/` (no `--autogenerate`).

## Entity-relationship diagram

```mermaid
erDiagram
    STUDENTS ||--o{ ASSIGNMENTS : "has"
    LOCKERS ||--o{ ASSIGNMENTS : "is given by"
    STUDENTS ||--o| USERS : "may sign in as"
    USERS ||--o{ AUTH_SESSIONS : "owns"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ AUDIT_EVENTS : "acts in"
    LOCKERS ||--o{ REPAIR_REQUESTS : "concerns"
    USERS ||--o{ REPAIR_REQUESTS : "reports (reporter)"
    USERS |o--o{ REPAIR_REQUESTS : "fixes (technician)"

    STUDENTS {
        int id PK
        string student_code UK
        string full_name
        datetime created_at
    }
    LOCKERS {
        int id PK
        string locker_number UK
        string location
        string block "building name, free text"
        int floor
        string locker_type "4 types"
        string status "available, occupied, maintenance, out_of_service"
        datetime created_at
    }
    ASSIGNMENTS {
        int id PK
        int student_id FK
        int locker_id FK
        datetime started_at
        datetime ended_at "null while active"
    }
    USERS {
        int id PK
        string username UK
        string password_hash
        string role "admin, student, technician"
        int student_id FK "only for students"
        bool is_active
    }
    AUTH_SESSIONS {
        string token_hash PK
        int user_id FK
        datetime expires_at
    }
    REPAIR_REQUESTS {
        int id PK
        int locker_id FK
        int reporter_id FK
        int technician_id FK
        string description
        string status "open, assigned, in_progress, resolved, cancelled"
        string resolution
        datetime created_at
        datetime closed_at
        datetime confirmed_at
        string reopen_comment
    }
    AUDIT_EVENTS {
        int id PK
        int actor_id FK
        string actor_username
        string action
        string entity_type
        int entity_id
        json before
        json after
        datetime occurred_at
    }
    NOTIFICATIONS {
        int id PK
        int user_id FK
        string title
        string message
        datetime created_at
        datetime read_at
    }
```

## Rules enforced by the database

- `students.student_code`, `lockers.locker_number`, `users.username` are unique.
- A student account must have a `student_id`; other roles must not (`ck_user_student_role`). One student has at most one account.
- Assignments reference students and lockers with `ON DELETE RESTRICT`: history is never lost by deleting a registry row.
- Sessions and notifications are deleted together with their user; audit events keep the actor's name when the user is removed (`ON DELETE SET NULL`).
- Enumerations (status, role, block, type) are stored as text with check constraints, which works the same on SQLite and PostgreSQL.
- The number of active assignments per locker is checked in the application inside a transaction: one place for single lockers, two for medium shared lockers.

## No column for the assignment term

The term is not stored: it is derived from `assignments.started_at` and the setting `ACADEMIC_YEAR_END` (see `backend/app/services/terms.py`). Changing the setting moves the date for all active assignments at once, which matches the rule "everyone leaves at the end of the academic year".

## Migrations

```powershell
cd backend
python -m alembic upgrade head     # apply
python -m alembic check            # the models match the migrations
```

CI applies migrations on SQLite and PostgreSQL and compares the result with the models.
