# Locker Management System

**Live Deployment:** [https://locker.b3mug1.dev](https://locker.b3mug1.dev)

**Diploma project topic:** “Development of an Information System for Managing Locker Allocation and Operations in an Educational Institution.”

The project concerns a web-based system for maintaining locker records, assignments, and fault reports. An initial working prototype now includes a role-aware React interface, a FastAPI API, PostgreSQL migrations, and a Docker Compose setup. The current process and user needs still require empirical validation.

## Problem and objective

According to the team's initial description, lockers are allocated manually and there is no unified service for recording and maintaining them. These claims have not yet been independently verified and are treated as hypotheses.

The project objective is to design, implement, and evaluate a system that supports locker records, assignments, and repair requests based on requirements validated by users and the organisation. Automated allocation is a conditional feature: its rules must be approved by the process owner before implementation.

## Target roles

- **Student** — views their own assignment and, if the process is confirmed, submits and tracks a repair request.
- **Administrator** — maintains registries and manages assignments and requests within approved authority.
- **Technician** — handles assigned requests and records repair outcomes.

The roles and permissions are provisional and require approval.

## Project scope

The provisional scope includes digital student and locker registries, assignment records, role-based access, and repair-request handling. Electronic locks, RFID and other physical-access technologies, payments, a mobile application, and integration with university systems are excluded from the baseline scope.

Social status, academic performance (GPA), and activity are not approved allocation criteria. Collecting or using them requires separate justification and approval.

## Technology stack

**Frontend**

![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)

**Backend and database**

![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic-E92063?style=flat-square&logo=pydantic&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-D71F00?style=flat-square&logo=sqlalchemy&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)
![Alembic](https://img.shields.io/badge/Migrations-Alembic-555555?style=flat-square)

**Deployment and CI**

![Docker Compose](https://img.shields.io/badge/Docker%20Compose-2496ED?style=flat-square&logo=docker&logoColor=white)
![NGINX](https://img.shields.io/badge/NGINX-009639?style=flat-square&logo=nginx&logoColor=white)
![Caddy](https://img.shields.io/badge/Caddy-1F88C0?style=flat-square&logo=caddy&logoColor=white)
![AWS EC2](https://img.shields.io/badge/AWS-EC2-FF9900?style=flat-square)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)

**Testing and linting**

![pytest](https://img.shields.io/badge/pytest-0A9EDC?style=flat-square&logo=pytest&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-34473C?style=flat-square&logo=vitest&logoColor=FCC72B)
![Ruff](https://img.shields.io/badge/Ruff-D7FF64?style=flat-square&logo=ruff&logoColor=black)

The FastAPI backend uses PostgreSQL in Docker Compose and supports SQLite for local development. The production setup uses AWS EC2 with Caddy for TLS and NGINX to serve the React application. WebSocket updates remain a possible future enhancement.

## Project materials

- [Live deployment](https://locker.b3mug1.dev)
- [Pre-defence report](Locker_Management_System_Pre_Defence_Repor.docx)
- [Backend API and setup guide](backend/README.md)
- [Frontend features and setup guide](frontend/README.md)
- [Architecture](docs/architecture.md)
- [Database and ER diagram](docs/database.md)
- [API overview](docs/api.md)
- [Testing: unit, end-to-end, load](docs/testing.md)
- [Demo script for the defence](docs/demo-script.md)
- [Production Docker Compose configuration](docker-compose.prod.yml)
- [Local Docker Compose configuration](compose.yaml)
- [CI verification workflow](.github/workflows/verify.yml)
- [Student questionnaire](https://forms.gle/SWRtDB8ZSErLt4qG6) — verify the form settings and consent-filtered results before citing the responses.

## Team

| Member | Study group | GitHub | Responsibility |
|---|---|---|---|
| Murat Bekzat Gizatuly | SE-2401 | [b3mug1](https://github.com/b3mug1) | Backend Developer / Team Lead; initial FastAPI registry and assignment API |
| Amanbek Nazarbek Toleubekuly | SE-2401 | [nazarrbek](https://github.com/nazarrbek) | Backend Developer / DevOps; remaining backend workflows and Docker setup |
| Sandybaev Daniyal Gabitovich | SE-2401 | [hqvnd](https://github.com/hqvnd) | Frontend Developer / QA; frontend implementation and interface verification |

**Academic supervisor:** Latuta Konstantin Nikolayevich.

## Project management and running the project

### Frontend

The React 18 + Vite frontend is in [`frontend/`](frontend/README.md). Administrators can manage locker and student registries, edit student and locker records, import registries from CSV with row-level validation errors, export students, lockers, and assignments as CSV, manage assignments (including searchable student selection, assigning from the locker map, transfer to another locker, and ending several assignments in one confirmed action), user accounts, and repair tickets, deactivate and reactivate accounts, reset another user's password, inspect audit history (with `action` and `actor_id` filters and `before`/`after` field diffs), and view live summary, location, and repair reports. A session survives a page reload until the browser tab is closed. Students can view their current and previous assignments, submit and track repairs, and cancel requests before they are assigned. For seven days after a repair is marked resolved, the student can confirm the result or reopen the request with a comment. Without feedback, the request stays resolved. Students can also view their profile, ask administrators to correct their data, and read what to do if they lose their key or forget their PIN. Technicians can view assigned tickets, filter and search the queue, see requests grouped by locker block and floor, read a student's reopening comment, start work, and record repair outcomes. All three roles can change their own password (entering the current password) and view personal in-app notifications with an unread counter in the navigation, unread filtering, and mark-as-read actions.

Run `npm ci` and `npm run dev` from `frontend/` with a local backend, or `npm test` (Vitest + React Testing Library) and `npm run build` to verify the client. A production Dockerfile and Nginx configuration are included.

Project tasks are tracked on the [YouTrack Agile board](https://nazarbek.youtrack.cloud/agiles/204-1/current). Dates, assignees, and statuses should be kept consistent with the pre-defence materials.

### Backend

The FastAPI backend (`v0.3.0`) is in [`backend/`](backend/README.md). It covers student and locker registries and locker assignments, using SQLite locally and a configurable PostgreSQL URL. It includes administrator-only in-place registry editing (`PATCH /students/{id}`, `PATCH /lockers/{id}`), atomic create-only CSV imports, formula-safe CSV exports, server-side list search and filters, bulk assignment ending, revocable bearer sessions, server-side roles, scoped repair workflows, in-app notifications, transactional audit events with `before`/`after` snapshots, administrator summary and location reports, Alembic migrations, and Docker Compose support. Registry editing and CSV imports are available in the administrator web UI. Do not commit passwords, API keys, or personal data; use synthetic records during development.

### Verification and CI

GitHub Actions ([`.github/workflows/verify.yml`](.github/workflows/verify.yml)) runs on pushes and pull requests across three jobs:

- **Frontend (Node.js 22):** `npm ci`, `npm test`, and `npm run build`.
- **Backend (Python 3.12 + PostgreSQL 16):** `ruff check app tests alembic` and `python -m pytest -q` against `TEST_DATABASE_URL`.
- **Compose stack:** `docker compose config --quiet`, full stack startup, `/api/v1/health/ready` and `/api/v1/students` (401) checks, `nginx -t`, and `alembic check`.

### Account and session management

- Administrators create accounts, deactivate or reactivate them, and reset another user's password. Self-deactivation and administrator reset of their own password are blocked.
- Each authenticated user can change their own password after providing the current password. New passwords must be 12–128 characters.
- Password changes and administrator resets revoke all sessions for the affected account, requiring a new sign-in. Successful account actions are recorded in the audit history.
- Passwords are stored as hashes and are never included in API account responses. See the [backend API guide](backend/README.md) for route details.

## Current status

An initial analysis-and-design package and a working prototype have been prepared. The prototype supports the three user roles, locker-assignment and repair workflows, account password management and administrator account reactivation, in-app notifications, administrator audit history and summary/location reports in the web UI, as well as administrator registry editing, atomic CSV imports with row-level errors, CSV exports, assignment transfer and bulk termination, audit `before`/`after` diffs, an unread notifications badge, a repair report, a searchable student picker with assignment from the locker map, session persistence across page reloads, and technician queue filters, search, grouping, and reopening comments in the web UI, backed by automated frontend, backend, and Compose CI checks. The preliminary summary of eight survey submissions still requires verification of consent filtering and denominators. Remaining work includes validating the current process and requirements with stakeholders, evaluating the interface with users, confirming role permissions and repair rules, reviewing production deployment needs, and obtaining verified substantive supervisor feedback. Tasks are tracked on the [YouTrack Agile board](https://nazarbek.youtrack.cloud/agiles/204-1/current).


## Run the complete local stack

Requires Docker Desktop (or Docker Engine) and Docker Compose v2.
From the repository root:

```sh
cp .env.example .env
# Set POSTGRES_PASSWORD to a random URL-safe value in .env.
docker compose up --build -d
docker compose exec backend python -m app.bootstrap
```

Open http://localhost:8080 and sign in with the administrator you just created.
`WEB_PORT` in `.env` changes the port. No default passwords are shipped.
Compose starts PostgreSQL, waits for database health, runs Alembic in a one-shot
`migrate` service, then starts the API and Nginx frontend after readiness checks.
The API and database are not published to host ports. The UI listens on loopback.
The API prefix in this stack is fixed at `/api/v1` to match Nginx and the frontend.

```sh
docker compose ps -a
docker compose logs migrate backend
docker compose exec backend alembic current
docker compose down
```

Database records persist in the `postgres_data` named volume across shutdowns.
Do not remove this volume unless intentionally discarding the database.
On upgrades, rerun `docker compose up --build -d` and inspect migration logs.
Environment configuration and credentials belong in ignored `.env` files.
See [backend instructions](backend/README.md) for permissions, API examples,
legacy database migration and verification. Repair rules and role permissions
are provisional and still require organisational approval.

## Production deployment (AWS)

The production stack is deployed to AWS EC2 behind a Caddy reverse proxy with TLS:

- **Public URL:** [https://locker.b3mug1.dev](https://locker.b3mug1.dev)
- **Configuration:** [`docker-compose.prod.yml`](docker-compose.prod.yml) and [`Caddyfile`](Caddyfile)

```sh
# Start production stack
docker compose -f docker-compose.prod.yml up -d --build

# Run migrations (handled automatically by the migrate service on startup)
docker compose -f docker-compose.prod.yml exec backend alembic current

# Create or bootstrap administrator
docker compose -f docker-compose.prod.yml exec backend python -m app.bootstrap
```

### Exports, backups, and external Nginx

The [backend guide](backend/README.md) documents administrator CSV exports,
[scheduled PostgreSQL backups and isolated restore verification](backend/README.md#postgresql-backup-and-isolated-restore), and trusted
proxy configuration. For external TLS termination, use
[`deploy/nginx.conf.example`](deploy/nginx.conf.example).
