# E. Architecture decision records

Each record names the requirements of [A-srs.md](A-srs.md) it serves. Status of all records: accepted, 21 December 2026.

| Record | Decision | Requirements | Defended by |
|---|---|---|---|
| ADR-1 | Access control in the backend through shared dependencies and ownership filters | NFR-1, NFR-2, FR-3, FR-12 | Murat Bekzat |
| ADR-2 | PostgreSQL with hand-written Alembic migrations, SQLite only for development | NFR-5, NFR-6, FR-10, FR-15 | Amanbek Nazarbek |
| ADR-3 | Opaque bearer tokens stored as hashes on the server | FR-19, FR-20, NFR-2, NFR-3 | Sandybaev Daniyal |
| ADR-4 | One AWS EC2 host with Docker Compose and deployment after CI | NFR-9, NFR-4, R-3 | Timur Imbergenov |

---

## ADR-1. Where access control is enforced

**Context.** Three roles see different data (FR-3, FR-12), and the charter requires that 100 % of cross-role attempts are rejected (SC2, NFR-1). Personal data must not leak through any response (NFR-2). The API has 45 protected routes, 29 of them for administrators only.

**Options.**
1. Hide actions in the React interface and trust the client.
2. Check the role and ownership in the FastAPI backend: the dependencies `current_user` and `admin_user` in `app/core/security.py` on every route, plus filters by owner (`reporter_id`, student) and assignee (`technician_id`) in each query.
3. PostgreSQL row-level security policies, with the user identity passed to the database on every connection.

**Decision.** Option 2, with the interface only hiding what the server would refuse anyway. Option 1 fails NFR-1 because any HTTP client can call the API directly. Option 3 gives a second line of defence but cannot run on SQLite, which the team uses for fast local tests (ADR-2), and moves business rules into SQL that the team cannot test with pytest.

**Consequences.**
- Cost: the ownership rule is repeated in many handlers, so one forgotten filter is a leak. This is why the proof of concept (`backend/tests/test_access_matrix.py`) reads the route list from the application and checks every route for every role; it adds about 9 s to the test run.
- Limitation: protection depends on the test staying in CI; a route that bypasses the dependencies would not be found by the inventory.

---

## ADR-2. Database and schema changes

**Context.** Assignment, transfer, bulk end and CSV import change several rows at once and must be atomic (NFR-5). Two administrators may assign the last free place at the same moment (NFR-6). History and audit must never be lost (FR-10, FR-15).

**Options.**
1. SQLite in production as well.
2. PostgreSQL in Docker Compose for production, SQLite for local development, schema changes only through hand-written Alembic migrations.
3. A document database (MongoDB).

**Decision.** Option 2. PostgreSQL gives row locks and transactions across tables that NFR-6 needs (verified by TC-26); foreign keys with `RESTRICT` keep assignment history (FR-10). SQLite keeps the 160 backend tests under three minutes on a laptop. Option 1 serialises all writes and has no row locking for concurrent assignments; option 3 has no foreign keys between lockers, assignments and requests, so FR-10 and NFR-5 would be enforced only in code.

**Consequences.**
- Cost: two SQL dialects; behaviour that differs (locking, search) needs the PostgreSQL integration tests, which run only when `TEST_DATABASE_URL` is set and in CI.
- Cost: every schema change needs a hand-written migration and `alembic check`, about 1–2 h each.

---

## ADR-3. Sessions and tokens

**Context.** Deactivating an account must end its sessions at once (FR-19); sessions expire after `SESSION_HOURS` (FR-20); no token or hash may appear in responses (NFR-2); repeated failed logins are limited (NFR-3).

**Options.**
1. Stateless JWT signed by the server.
2. Random opaque bearer token; only its SHA-256 digest is stored in `auth_sessions` with an expiry time.
3. Server-side session cookie (`HttpOnly`, `SameSite`).

**Decision.** Option 2. A JWT stays valid until it expires, so FR-19 would need a revocation list, which removes its advantage. An opaque token is deleted with the session row, so deactivation and logout take effect on the next request (TC-15, TC-16). Storing only the digest means a database copy does not reveal usable tokens. Option 3 is equally revocable but needs CSRF protection for every state-changing request, which adds work on all 29 administrator routes.

**Consequences.**
- Cost: one database read per request to check the session.
- Limitation: the browser keeps the token in `sessionStorage`, which a script injected through XSS could read; the interface renders no user HTML, and this is listed as a residual risk.

---

## ADR-4. Hosting and deployment

**Context.** The pilot needs a reachable HTTPS site (SC1 sessions), daily backups that can be restored (NFR-9), and acceptable latency for 20 concurrent users (NFR-4). The budget is the team's own money.

**Options.**
1. One AWS EC2 instance with Docker Compose (`caddy`, `frontend`, `backend`, `migrate`, `db`), shared with another student project; GitHub Actions deploys `main` after the checks pass.
2. Managed services: a platform-as-a-service for the API and a managed PostgreSQL database.
3. A server of the university.

**Decision.** Option 1. It reuses an instance the team already pays for, keeps the production stack identical to `compose.yaml`, and the backup timer and restore check (TC-28) cover NFR-9. Option 2 removes server maintenance but adds a monthly charge for the managed database for the whole course; option 3 depends on the IT department's approval, which is not available before the pilot (R-1).

**Consequences.**
- Cost: the host is a single point of failure shared with another project (risk R-3); a separate `t3.small` would cost about 17.52 USD per month.
- Limitation: Caddy configuration is shared, so a change by the other project can break the site; the deploy script never edits the Caddyfile, `.env` or the database volume.
