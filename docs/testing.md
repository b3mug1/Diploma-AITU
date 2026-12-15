# Testing

| Level | Tool | Where | What it covers |
|---|---|---|---|
| Backend unit and API | pytest | `backend/tests` | Auth, roles and data isolation, registry, assignments (transfer, bulk end, terms and reminders), repair workflow, CSV import and export, audit snapshots, reports and trends, security hardening. |
| Database integration | pytest on PostgreSQL | `backend/tests/test_postgres*.py`, `test_migrations.py` | Migrations, races between concurrent requests, search. Runs when `TEST_DATABASE_URL` is set; uses a separate schema. |
| Frontend components | Vitest, React Testing Library | `frontend/src/**/*.test.jsx` | Dashboards of the three roles, reports, notifications, API client, i18n completeness (every Russian text has Kazakh and English), theme, QR encode/decode. |
| End-to-end | Playwright | `frontend/e2e` | Real browser against a real API and a throw-away database: sign-in, role access, the complete repair flow across three accounts, QR link, theme persistence. |
| Load | Python script | `backend/loadtest/run.py` | Concurrent reads of the main administrator endpoints; reports requests per second and latency percentiles. |
| Static checks | ruff, `alembic check` | backend | Lint, formatting, models match migrations. |

## Commands

Backend, from `backend/`:

```powershell
python -m pytest -q
ruff check app tests alembic
ruff format --check app tests alembic
python -m alembic check
```

PostgreSQL integration tests (a disposable database, never production):

```powershell
$env:TEST_DATABASE_URL = "postgresql+psycopg://user:password@localhost:5432/locker_test"
python -m pytest -q tests/test_migrations.py tests/test_postgres.py
```

Frontend, from `frontend/`:

```powershell
npm ci
npm test            # Vitest (src only)
npm run build
npm run test:e2e    # Playwright
```

### End-to-end tests

`npm run test:e2e` starts the API on port 8100 with a temporary SQLite database (migrations, first administrator, synthetic accounts) and Vite on port 5174, then drives the installed Google Chrome. Set `E2E_BROWSER=msedge` to use Edge. Nothing is downloaded and no real data is touched; the password of the test accounts is random for every run and exists only in the process environment.

In GitHub Actions the `e2e` job of `verify.yml` runs the same command on every push and pull request with the Chrome of the runner image; traces of failed runs are kept as the `e2e-traces` artifact for 7 days, and automatic deployment waits for this job.

Scenarios in `frontend/e2e/flows.spec.js`:

1. A wrong password is rejected; the administrator signs in and out.
2. A student sees the locker and its due date; a locker link opens the repair form.
3. A repair request travels from the student, via the administrator's assignment, to the technician who starts and resolves it; the student receives a notification.
4. The administrator opens a locker through its QR link; a student has no access to administrator screens.
5. The chosen theme survives a reload.

### Load test

Run against a local or staging copy, not production:

```powershell
$env:LOAD_USERNAME = "<administrator>"; $env:LOAD_PASSWORD = "<password>"
python backend/loadtest/run.py --base-url http://127.0.0.1:8000 --users 20 --seconds 15
```

Example on a development laptop (one uvicorn process, SQLite, 40 lockers, 21 assignments), 20 simultaneous users for 10 seconds: 872 requests, 0 errors, about 86 requests per second, p95 latency 210 to 370 ms per endpoint. This shows that the reads scale to a class-sized load without errors; it is not a production benchmark, because production runs PostgreSQL behind nginx and Caddy.

## What is not covered

Real camera scanning (it needs a phone, HTTPS and a printed sticker, so it is checked by hand), email or push delivery (does not exist), and visual regression.
