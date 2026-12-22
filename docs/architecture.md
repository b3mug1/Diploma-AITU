# Architecture

Lockera (Diploma-AITU) is a web system for lockers, assignments and repair requests in an educational institution: a school, college or university. This page describes the parts of the system and how they talk to each other.

## Components

```mermaid
flowchart LR
    user([Student / administrator / technician]) -->|HTTPS| cf[Cloudflare]
    cf --> caddy[Caddy: TLS, routing]
    caddy -->|locker.b3mug1.dev| web[Frontend container: nginx + React build]
    web -->|/api/* proxy| api[Backend container: FastAPI + SQLAlchemy]
    api --> db[(PostgreSQL)]
    migrate[migrate: Alembic] -.->|upgrade head before start| db
    caddy -.->|other hosts| other[Other projects on the same server]
```

| Part | Technology | Notes |
|---|---|---|
| Frontend | React 18, Vite, plain CSS, Anime.js | Single-page app without a router: the screen depends on the role. Own dependency-free i18n (ru, kk, en), light and dark theme, QR scanner (`jsqr`) and QR generator (`qrcode`) running in the browser. |
| Backend | Python 3.11+, FastAPI, Pydantic, SQLAlchemy | Routers in `backend/app/api`, models in `app/db/models.py`, shared logic in `app/services` (audit, notifications, assignment terms). |
| Database | SQLite locally, PostgreSQL in Docker Compose | Schema is changed only through hand-written Alembic migrations. |
| Deployment | Docker Compose, nginx, Caddy, AWS EC2 | `docker-compose.prod.yml` for production, `compose.yaml` locally. Caddy is shared with another project and is never replaced as a whole. |
| CI | GitHub Actions | Lint, format check, backend tests (unit, API, PostgreSQL integration), frontend tests and build. |

There is no Celery, Redis, WebSocket or separate mobile client. The app is responsive and works on phones in the browser.

## Roles and access

| Role | Can do | Cannot do |
|---|---|---|
| Student | See own locker(s), due date and profile; create, cancel and rate repair requests for own lockers; read own notifications. | See other students, other people's lockers or requests. |
| Technician | See repair requests assigned to them; start work and resolve. | See unassigned requests, the registry or reports. |
| Administrator | Manage students, lockers, assignments, accounts; assign technicians; see audit history and reports; import and export CSV. | Nothing is hidden, but every change is written to the audit history. |

The interface hides unavailable actions, but access is always enforced by the backend: the role comes from the verified server-side session, never from the request. Dependencies `current_user` and `admin_user` guard the routes.

## Authentication

1. `POST /auth/login` checks the password hash and creates a random bearer token. Only the token's hash is stored (`auth_sessions`).
2. The browser keeps the token in `sessionStorage` and sends it in the `Authorization` header. Sessions expire after `SESSION_HOURS` and are removed on logout or deactivation of the account.
3. Login attempts are rate-limited per client. Passwords, hashes and tokens are never returned by the API or written to logs.

## Main flows

### Assignment and its term

An administrator assigns a free locker to a student. Medium lockers (shared key or PIN) have two places, students split them themselves. Every assignment lasts until the end of the academic year (`ACADEMIC_YEAR_END`, `MM-DD`, default `06-30`); the API returns it as `due_date`. When a student reads their notifications, reminders for 30, 7 and 1 days before the date and one after it are created once each. Nothing ends automatically.

### Repair request

```mermaid
stateDiagram-v2
    [*] --> open: student reports
    open --> assigned: administrator picks a technician
    assigned --> in_progress: technician starts
    in_progress --> resolved: technician describes the result
    open --> cancelled: administrator
    assigned --> cancelled: administrator
    in_progress --> cancelled: administrator
    open --> cancelled: student (while unassigned)
    resolved --> [*]: student confirms or reopens within 7 days
```

Each step creates notifications for the people concerned and an audit event with the state before and after.

### QR codes

A sticker contains only `https://<site>/l/<locker number>`. Opening it, or scanning it in the app, leads to a role-specific action after sign-in (administrator: the locker in the registry; student: repair form for own locker; technician: queue filtered by the locker). The sticker gives no access by itself.

## Cross-cutting rules

- **Validation on the server.** Pydantic schemas validate all input; frontend checks are only a convenience.
- **Transactions.** Operations on several records (transfer, bulk end, CSV import) are atomic and roll back on error.
- **Audit.** Administrator actions and repair transitions are stored in `audit_events` with before/after snapshots.
- **CSV.** Exports neutralise formula injection; imports are all-or-nothing.
- **Data.** Development and tests use synthetic data only.

## Where things are

```
backend/app/api        routers and API schemas
backend/app/core       settings and security
backend/app/db         models and connection
backend/app/services   audit, notifications, assignment terms
backend/alembic        migrations
backend/tests          unit, API and PostgreSQL integration tests
backend/loadtest       load test script
frontend/src           screens by role, insights, layout, i18n, ui
frontend/e2e           Playwright end-to-end tests
deploy                 server deployment scripts
docs                   this documentation
```
