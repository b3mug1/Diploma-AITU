# D. Architecture diagrams

The one-page system of the Project Sketch (Sketch 5) is redrawn in the C4 model (levels 1–3) and UML. Every name in the diagrams is the name used in the code: Compose services in `docker-compose.prod.yml` (`caddy`, `frontend`, `backend`, `migrate`, `db`), Python modules in `backend/app`, tables in `backend/app/db/models.py`. The riskiest part from Sketch 4 is marked ★ (`app.core.security`, see [F-proof-of-concept.md](F-proof-of-concept.md)).

The SVG files are in [diagrams/](diagrams/).

## Figure 1. System context (C4 level 1)

![System context](diagrams/01-context.svg)

Students, administrators and technicians use the system over HTTPS. Requests pass through Cloudflare; the system runs on AWS EC2 and is deployed by GitHub Actions after the checks pass.

## Figure 2. Containers (C4 level 2)

![Container diagram](diagrams/02-container.svg)

| Container | Technology | Responsibility | Requirements |
|---|---|---|---|
| `caddy` | Caddy | TLS termination and routing of the site host; shared with another project | NFR-2 (tokens only over TLS), ADR-4 |
| `frontend` | nginx, React 18 (Vite build) | Screens of the three roles, QR scanner, i18n; proxies `/api/*` | FR-1–FR-5, FR-14, FR-21, FR-24, FR-25, NFR-7, NFR-8 |
| `backend` | Python 3.11+, FastAPI, SQLAlchemy | REST API `/api/v1`, access control, workflow rules, audit, notifications | all FR, NFR-1–NFR-6 |
| `db` | PostgreSQL | Registries, assignments, repair requests, sessions, audit, notifications | FR-10, FR-15, NFR-5, NFR-6, NFR-9 |
| `migrate` | Alembic | Applies hand-written migrations before `backend` starts | NFR-9, FR-10 (schema changes keep data) |

## Figure 3. Components of `backend` (C4 level 3)

![Component diagram](diagrams/03-component.svg)

| Component | Responsibility | Requirements |
|---|---|---|
| `app.core.security` ★ | `current_user`, `admin_user`, password hashing, token digest, login rate limit | NFR-1, NFR-2, NFR-3, FR-20 |
| `app.api.auth` | Login, logout, accounts, student accounts with one-time passwords, deactivation, password reset | FR-19, FR-20, FR-24 |
| `app.api.students`, `app.api.lockers` | Registries and locker status | FR-6, FR-7 |
| `app.api.registry_imports` | Atomic CSV import | FR-6, NFR-5 |
| `app.api.assignments` | Assign, transfer, end, bulk end, history | FR-1, FR-7–FR-10, NFR-6 |
| `app.api.allocations` | Priority allocation: proposal, confirmation in one transaction | FR-21, NFR-5 |
| `app.api.repairs` | Repair workflow, automatic assignment and visibility | FR-2–FR-4, FR-11–FR-13, FR-23, FR-25 |
| `app.api.exports` | CSV exports | FR-17 |
| `app.api.insights` | Notifications, audit list, reports | FR-15, FR-16, FR-18, FR-22 |
| `app.api.profile` | Student profile and correction request | FR-1 |
| `app.services.audit` | Before/after snapshots in the same transaction | FR-15, NFR-5 |
| `app.services.activity` | In-app notifications | FR-16 |
| `app.services.terms` | Due dates and reminders | FR-1, FR-5 |
| `app.db.models` | ORM models (Figure 5) | FR-10, NFR-5 |

## Figure 4. Core scenario (UML sequence)

![Sequence diagram](diagrams/04-sequence.svg)

The core scenario runs from a student's report to the student's confirmation: create (FR-2) → automatic assignment (FR-23), which an administrator can change (FR-11) → in progress and resolved (FR-13) → notification (FR-16) → confirmation (FR-4). Every call passes `current_user`; the assign call also passes `admin_user`, and the status calls check that the caller is the assigned technician (ADR-1). Each change writes an audit event in the same transaction (FR-15). The proof of concept tests the checks shown in this scenario.

## Figure 5. Data model

![Data model](diagrams/05-data-model.svg)

Main rules: an assignment is active while `ended_at` is null; active assignments of a locker never exceed its capacity (1, or 2 for medium shared lockers); assignment rows are never deleted (FR-10); only the SHA-256 digest of a session token is stored (ADR-3).
