# Locker Management API

FastAPI + SQLAlchemy, SQLite for local development, PostgreSQL for Compose.
Python 3.11+ is required. Use synthetic records during development.

## Local setup

From `backend/` (POSIX shell):

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
python -m app.bootstrap
python -m app.seed  # optional synthetic demo records
uvicorn app.main:app --reload
```

On PowerShell use `py -m venv .venv`, `.venv\Scripts\Activate.ps1`, and
`Copy-Item .env.example .env`. Bootstrap prompts for the first administrator's
username and password without echoing the password, or accepts `ADMIN_USERNAME`
and `ADMIN_PASSWORD` environment variables for non-interactive setup. It refuses
to run when an active administrator exists. There are no default credentials or
public signup. Administrators create subsequent users via `/users`.

`python -m app.seed` is an idempotent helper for local development and demos that
populates synthetic students (`SYN-001`–`SYN-006`), lockers across blocks
`C1`–`C3` (single and shared types), sample assignments, and repair requests.

Swagger UI: http://127.0.0.1:8000/docs. Login returns an opaque bearer token;
enter it using **Authorize** in Swagger. Tokens expire after `SESSION_HOURS`
(default 8, range 1–168), are stored as SHA-256 digests, and are revoked by logout
or account deactivation. Passwords use scrypt with a random per-user salt.
Usernames are case-insensitive ASCII letters, digits, `_`, `.`, and `-`.
New passwords require 12–128 characters. Passwords and hashes are never returned.

## Routes and permissions

All routes use `/api/v1` by default (`API_PREFIX` locally).

| Method | Route | Access / behavior |
|---|---|---|
| GET | `/health`, `/health/ready` | Public liveness / database readiness |
| POST | `/auth/login` | Username/password JSON; returns token and expiry |
| GET | `/auth/me` | Current authenticated account |
| POST | `/auth/logout` | Revoke current session; 204 response |
| POST | `/auth/change-password` | Current user; requires current and new password, revokes all sessions |
| POST, GET | `/users` | Administrator creates/lists accounts; list filters: `q`, `role`, `is_active` |
| POST | `/users/{id}/deactivate` | Administrator; revokes all sessions; cannot deactivate self |
| POST | `/users/{id}/activate` | Administrator; restore a deactivated account |
| POST | `/users/{id}/reset-password` | Administrator; set another user's password and revoke their sessions |
| POST, GET | `/students` | Administrator registry; list search: `q` |
| GET | `/students/export` | Administrator-only UTF-8 CSV (`student_code`, `full_name`) |
| PATCH | `/students/{id}` | Administrator; edit code/name in place |
| POST | `/students/import` | Administrator; atomic, create-only CSV import |
| POST, GET | `/lockers` | Administrator registry; list filters: `q`, exact `location`, `status` |
| GET | `/lockers/export` | Administrator-only UTF-8 CSV (`locker_number`, `location`, `status`) |
| PATCH | `/lockers/{id}` | Administrator; edit number/location/block/floor/type in place |
| POST | `/lockers/import` | Administrator; atomic, create-only CSV import |
| GET | `/lockers/{id}` | Administrator; student for an assigned or personally reported locker; technician for a locker linked to an assigned request |
| PATCH | `/lockers/{id}/status` | Administrator; assignment and repair guards |
| POST | `/assignments` | Administrator; only available lockers with no active repair |
| GET | `/assignments` | Administrator: all; student: own; technician: denied; filters: `student_id`, `locker_id` |
| GET | `/assignments/export` | Administrator-only UTF-8 CSV; `active_only=true` by default |
| POST | `/assignments/{id}/end` | Administrator; releases locker or holds it for open repair |
| POST | `/assignments/end-bulk` | Administrator; atomically end the listed active assignments |
| POST | `/assignments/{id}/transfer` | Administrator; atomically moves active assignment to another available locker |
| POST | `/repairs` | Student: currently assigned locker only; administrator: any locker |
| GET | `/repairs`, `/repairs/{id}` | Administrator: all; student: own reports; technician: assigned reports |
| POST | `/repairs/{id}/assign` | Administrator assigns/reassigns an open or assigned ticket to active technician |
| PATCH | `/repairs/{id}/status` | Assigned technician or administrator, subject to transitions below |
| POST | `/repairs/{id}/cancel` | Student cancels their own open request before it is assigned |
| POST | `/repairs/{id}/feedback` | Student confirms their own resolved repair with `{"fixed":true}` or reopens it with `{"fixed":false,"comment":"..."}` within seven days |
| GET | `/profile` | Student reads their username, student code, and full name |
| POST | `/profile/correction` | Student sends a 5–300 character `message` to administrators. Returns 204 on success or 429 for a repeat within ten minutes |
| GET | `/notifications` | Current user's notifications; supports `?unread_only=true` and pagination |
| POST | `/notifications/{id}/read` | Mark an owned notification as read |
| GET | `/admin/audit-events` | Administrator-only action history; optional `action` and `actor_id` filters |
| GET | `/admin/reports/summary` | Administrator-only locker, assignment, student and occupancy totals |
| GET | `/admin/reports/locations` | Administrator-only locker counts by location and status |

List endpoints accept `offset` (>=0), `limit` (1–100, default 50).
`/assignments` defaults to `active_only=true`; `/repairs` accepts a `status` filter.
Student and locker `q` searches are case-insensitive partial matches; `/users?q=`
searches usernames. Search metacharacters `%` and `_` are treated literally.
`/lockers?location=` is an exact location filter, and its
existing `status` filter remains available. User filters accept `role=admin`,
`role=student`, or `role=technician`, plus `is_active=true|false`. Assignment
filters may be combined and are also applied to a student's own visible
assignments.
Student users require a unique `student_id` referencing the student registry;
admin and technician accounts must not have a student link. No GPA, social status,
or automatic allocation rules are implemented.
Passwords must be 12–128 characters. After a password change or administrator reset,
the affected user must sign in again. Passwords are never returned by the API;
successful password and account-status changes are recorded in the audit history.

Notifications are stored in the database and retrieved through the API (and
displayed in the frontend web UI); email and push delivery are not included.
Students with an active account are notified when their locker assignment starts,
transfers, or ends. Technicians and repair reporters are notified as a request
progresses; administrators are notified about new repair requests and lockers
moved to maintenance or out of service. Users without an account cannot receive
notifications. Audit events record successful registry, assignment, repair and
account changes in the same transaction as the change. They include the actor,
action, entity and time; login and notification reads are outside this
business-event history.

CSV exports use UTF-8 with a BOM for spreadsheet compatibility. Cells beginning
with `=`, `+`, `-`, `@`, tab, or carriage return are prefixed with a single quote
to prevent spreadsheet formula interpretation. Student and locker exports
contain only the documented registry columns; assignment export includes linked
student and locker details, with `active_only=false` to include history.

To end several assignments at semester/year end, send the active assignment IDs
in one request. The operation rejects the whole request if an ID is missing or
already ended; it records an `assignment.ended` event with `before`/`after`
snapshots for every assignment, plus a summary `assignment.bulk_ended` event.
It notifies each student with an active account in the same transaction. To end
all active assignments instead of selecting IDs, use `{"all_active":true}`:

```sh
curl -X POST http://127.0.0.1:8000/api/v1/assignments/end-bulk \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"assignment_ids":[12,13,14]}'
# Or end every currently active assignment:
curl -X POST http://127.0.0.1:8000/api/v1/assignments/end-bulk \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"all_active":true}'
```

The response is the list of ended assignments. A locker with an active repair is
put in `maintenance`; otherwise its status reflects any remaining active
assignments and available capacity.

Reports are live aggregates with no student names. Occupancy rate is occupied
lockers divided by all lockers, multiplied by 100; an empty registry returns 0.
Lockers without a location are grouped as `Unspecified`.

Example user JSON (administrator bearer header required):

```json
{"username":"student-example","password":"choose-a-unique-password","role":"student","student_id":1}
```

## Registry editing and CSV imports

`PATCH /students/{id}` accepts `student_code` and/or `full_name`.
`PATCH /lockers/{id}` accepts `locker_number`, `location`, `block`, `floor`, and
`locker_type`. Campus block, floor, and type must be supplied or cleared together.
Send `{"location":null}` to clear the free-form location. For example:

```sh
curl -X PATCH http://127.0.0.1:8000/api/v1/students/1 \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"student_code":"SYN-002","full_name":"Synthetic Student"}'
```

At least one field is required. Unknown fields, null required fields, blank
identifiers/names, NUL characters and overlong values return 422. Identifiers
are limited to 64 characters; names and locations to 200. Leading/trailing
whitespace is trimmed. Identifiers remain case-sensitive, matching the existing
registry uniqueness policy. Duplicate identifiers return 409; missing records
return 404. No-op updates succeed without another audit event. Record IDs,
creation timestamps, linked accounts, active/ended assignments and repairs are
preserved. Locker status can only be changed through the existing guarded
`PATCH /lockers/{id}/status` endpoint.

Campus location values are `C1`, `C2`, or `C3`; floors are `1`, `2`, or `3`.
Locker types are `small_single_key` (one student, key), `medium_shared_key`
(two students, key), `medium_shared_pin` (two students, PIN), and
`large_single_pin` (one student, PIN). For example:

```json
{
  "locker_number": "C2-2-M1",
  "block": "C2",
  "floor": 2,
  "locker_type": "medium_shared_pin"
}
```

The three campus fields are optional together for compatibility with existing
records; if any is supplied, all three are required. Shared types allow two
different students to be assigned at once. The second active assignment fills
the locker; ending either assignment frees a student place. One-student types
allow only one active assignment. Assignment capacity and active repair guards
are enforced by the API, and changing a type below its current assignment count
returns **409**. The API accepts the same optional campus columns on locker CSV
imports (`block`, `floor`, `locker_type`); if provided, all three must be filled
for every imported locker.

Imports accept the CSV file as the **raw request body** with
`Content-Type: text/csv`, rather than multipart form data or JSON. Use UTF-8
(optional BOM), comma separators, and a header row. Column order may vary;
unknown, repeated or missing required headers are rejected.

Students (`student_code` and `full_name` are both required):

```csv
student_code,full_name
SYN-001,Synthetic Student
SYN-002,"Example, Student"
```

Lockers (`locker_number` required; `location` optional):

```csv
locker_number,location,block,floor,locker_type
SYN-A1,East corridor,C1,1,small_single_key
SYN-A2,West corridor,C2,2,medium_shared_pin
```

```sh
curl -X POST http://127.0.0.1:8000/api/v1/students/import \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: text/csv' \
  --data-binary @students.csv
# For lockers: use /api/v1/lockers/import and @lockers.csv
```

A successful import returns **201** with `{"created":2}`. Imports only create
records: existing identifiers are errors and never overwrite registry entries.
New lockers are always `available`; CSV cannot set status, IDs or assignments.
Empty/omitted CSV locations become null. Files are limited to 1 MiB and 1000 data
rows (413); other content types return 415. CSV quoting supports commas and
newlines in fields; completely blank lines are ignored. Headers and empty files
are checked before writes.

Every row is validated before insertion. Errors return **422**, for example:

```json
{
  "detail": {
    "message": "Import rejected; no rows saved.",
    "errors": [
      {"row": 3, "field": "student_code", "message": "Duplicate identifier in CSV."},
      {"row": 4, "field": "full_name", "message": "String should have at least 1 character"}
    ]
  }
}
```

Row numbers are physical CSV line numbers (header is line 1); a multiline record
uses its ending line. Encoding/header errors identify line 1. Validation gathers
row errors across the file; malformed CSV stops parsing at the broken record.
Any validation error rejects the whole file. Database unique constraints remain
the final protection against concurrent inserts/edits: a late conflict returns
**409** with row details and rolls back all inserted rows and their audit events.
Correct the file or refresh the registry before retrying.

`GET /admin/audit-events?offset=0&limit=50` returns the existing administrator-only
audit history, including registry events. The existing `action` and `actor_id`
filters remain available.
Each includes actor ID/username, `occurred_at`, `entity_type` (`student`/`locker`),
record ID, action (`student.created`, `student.updated`, `student.imported`,
`locker.created`, `locker.updated`, `locker.imported`, `locker.status_changed`),
and `before`/`after` values. Create/import events have `before:null`. Existing
events and non-registry events may have null snapshots. Successful edits, direct creates,
manual status changes and each imported row are logged in the same transaction
as the record change; failed operations leave no successful-change events.
Assignment, repair and account events continue to use the same audit log;
this change adds field snapshots for direct registry edits and imports.
There is no API for modifying/deleting audit entries. This is a database audit
log, not a tamper-proof external archive; access to personal data must follow
the deployment's approved permissions and retention policy.

## Provisional repair policy

These implementation rules require process-owner approval before real use.

1. Student or administrator posts `{"locker_id":1,"description":"Door hinge is broken"}`.
   Only one open/assigned/in-progress repair per locker is allowed (database index).
2. Administrator posts `{"technician_id":3}` to `/repairs/{id}/assign`:
   `open → assigned`. Reassignment is allowed while `assigned`.
3. Assigned technician or administrator patches `{"status":"in_progress"}`:
   `assigned → in_progress`.
4. They patch `{"status":"resolved","resolution":"Replaced hinge"}`:
   `in_progress → resolved`. An outcome is mandatory.
5. Administrator may cancel any nonterminal request using
   `{"status":"cancelled","resolution":"Reason for cancellation"}`.
   The student who reported the fault may cancel their own request while it is `open`.
6. Within seven days of resolution, the student who reported the fault can confirm
   the result or report that the problem remains with a 5–1000 character comment.
   Reopening requires a current assignment to that locker and no other active
   request for it. The ticket returns to the same active technician, or to `open`
   if that technician is unavailable. A ticket stays resolved without feedback.

Creating a repair holds an available locker in `maintenance`; an occupied locker
keeps its assignment. Ending that assignment while repair is open sets
`maintenance`, so the locker cannot be reissued. Closing a ticket releases a
maintenance locker according to its active assignment; `out_of_service` remains
an explicit administrator decision. Opening a repair prevents new assignments
even while a locker is occupied. Student cancellation and feedback apply only
to requests they reported. Unauthorized ticket reads return 404.

PostgreSQL mutations lock the same locker row before checking/changing state;
partial unique indexes also prevent duplicate active assignments and repairs.
SQLite is for single-process development; PostgreSQL integration tests exercise
concurrent transactions.

## Migrations and existing prototype databases

Startup does not create or change tables. `alembic upgrade head` is mandatory.
`0001` represents the original registry schema; `0002` adds users, sessions, repairs;
`0003` adds notifications and audit events. `0004` adds nullable before/after
snapshots to existing audit events; `0005` adds locker campus/type fields and
supports up to two active student assignments for shared locker types. `0006`
adds nullable repair confirmation timestamps and reopening comments while
preserving existing repair requests. Downgrading to `0005` removes those two
fields. Migrations preserve existing registry records and assignment history. Existing lockers keep
null campus/type fields and retain one-student capacity until classified. Run
`alembic upgrade head` before starting this version. Downgrading to `0003` removes
the snapshots and campus/type fields and restores the one-active-assignment limit.

For an existing database created by the original prototype, back it up, stop the
old API, and verify it contains exactly the original three tables and indexes
before adopting the baseline:

```sh
alembic stamp 0001
alembic upgrade head
python -m app.bootstrap
```

Do not stamp an empty or modified schema. For a new database use only
`alembic upgrade head`. PostgreSQL URLs must use `postgresql+psycopg://`.
`alembic downgrade 0001` removes accounts, sessions, repairs, notifications and audit events;
rollback is for disposable environments or planned restoration from backup.

## Verification

```sh
pip install -r requirements-dev.txt
python -m pytest -q
ruff check app tests alembic
ruff format --check app tests alembic
alembic check
```

For PostgreSQL integration, set `TEST_DATABASE_URL` to a dedicated local test
server and rerun pytest. Each integration fixture creates/removes a uniquely
named schema; the role needs schema creation permissions. Opt-in tests verify
migrations, competing assignments/repair operations, and competing student/locker
CSV imports after duplicate prechecks. The default suite checks
SQLite, health/bootstrap flows, role/ownership isolation, session
expiry/logout/deactivation, lifecycle validation, assignment transfers, the
idempotent demo seeder, registry editing, CSV error reporting and full rollback,
transactional audit events, OpenAPI contracts, and preservation of legacy
assignment history and audit entries during upgrades.

## Deployment and limits

Use the repository-root [`compose.yaml`](../compose.yaml) for local Compose or
[`docker-compose.prod.yml`](../docker-compose.prod.yml) (with [`Caddyfile`](../Caddyfile)
and a dedicated `migrate` service running `alembic upgrade head`) for production
deployment. The checked-in `requirements.lock` records the dependencies used for
the Linux container. Regenerate deliberately with
`uv pip compile backend/requirements.txt -o backend/requirements.lock`.

Compose binds the UI to loopback, keeps PostgreSQL/API on the internal network,
and rate-limits login attempts at Nginx. For a shared deployment configure TLS,
trusted proxy settings, backups and restore procedures, monitoring and a reviewed
permissions policy. The baseline has no password recovery, MFA, institutional SSO,
tamper-resistant audit storage, or automated allocation. The web UI includes
administrator, student, and technician dashboards. Business validation and
approval remain external work.

### PostgreSQL backup and isolated restore

The EC2 deployment uses a systemd timer to create a PostgreSQL custom-format
archive daily at 02:00 `Asia/Almaty`. Archives are stored on the EC2 instance in
`/var/lib/diploma-aitu-backups`, a root-owned directory with mode `0700`.
Use an encrypted EC2 volume for this directory. The backup and database share the
instance, so losing the instance storage can also destroy the backups.

The job runs `pg_dump` in the production Compose database container over its local
socket using the configured PostgreSQL user and database. Keep the deployment
`.env` outside Git and restrict access to it. The job writes an archive with mode
`0600`, checks that `pg_restore` can read the whole archive, and then publishes it
by renaming it. After a successful backup it removes matching archives at least
seven days old. If backup creation or verification fails, the journal reports the
failed stage and existing archives stay available.

Install the units on a Linux EC2 host with systemd and Docker Compose v2. The
service assumes the deployment checkout is at `/srv/diploma-aitu`. If it is
elsewhere, set the actual script path in `ExecStart` before installing the unit.
Run these commands from the deployment checkout:

```sh
sudo install -m 0644 deploy/systemd/diploma-aitu-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now diploma-aitu-backup.timer
sudo systemctl list-timers --all diploma-aitu-backup.timer
```

Trigger an immediate backup and inspect the job status and log:

```sh
sudo systemctl start diploma-aitu-backup.service
sudo systemctl status diploma-aitu-backup.service --no-pager
sudo journalctl -u diploma-aitu-backup.service -n 30 --no-pager
sudo ls -l /var/lib/diploma-aitu-backups/
```

Select a finished archive to verify. The command creates an isolated PostgreSQL
16 container with no external network and temporary storage, restores the archive
in one transaction, checks the Alembic revision and registry row counts, and
removes the container when it exits. Compare the counts against known values for
the archive when available. For an off-host restore drill, copy the archive to an
authorized test host using protected storage and transport.

```sh
sudo ./deploy/verify-postgres-restore.sh /var/lib/diploma-aitu-backups/ARCHIVE.dump
```

For recovery, restore the verified archive into a new empty database on a separate
PostgreSQL instance. Provision the application role first and run the following
from a trusted recovery host. Pass the connection settings through libpq and use a
restricted `.pgpass` file or your deployment secret store for the password:

```sh
PGHOST=recovery-db.example PGUSER=locker PGDATABASE=locker_recovery \
  pg_restore --no-password --exit-on-error --single-transaction \
  --no-owner --no-privileges /path/to/ARCHIVE.dump
```

Validate the recovered data and apply any newer Alembic migrations to the recovered
database before pointing the application at it.

### External Nginx TLS reverse proxy

[`../deploy/nginx.conf.example`](../deploy/nginx.conf.example) is a TLS-ready
site template for deployments where Nginx terminates HTTPS and proxies API and
frontend traffic to loopback services. It redirects port 80 to HTTPS, enables
TLS 1.2/1.3 and HSTS, permits 10 MiB request bodies (CSV import itself is capped
at 1 MiB), and sets `Host`, `X-Real-IP`, `X-Forwarded-For`, and
`X-Forwarded-Proto` at the trusted edge. Replace the hostname and certificate
paths. It assumes the API and frontend are reachable at `127.0.0.1:8000` and
`127.0.0.1:8080`; publish those ports on loopback only, never on a public
interface.

Uvicorn ignores forwarded headers by default in the shipped container command.
If the backend needs HTTPS client scheme or client IP information, enable proxy
headers only when all direct backend access is restricted to the trusted Nginx
peer. Override its command with the actual peer IP/CIDR observed by the backend,
for example (use the concrete Nginx peer address/subnet for the deployment;
never use `*`):

```sh
uvicorn app.main:app --host 0.0.0.0 --port 8000 \
  --proxy-headers --forwarded-allow-ips=127.0.0.1
```

Do not use `--forwarded-allow-ips=*` on a reachable backend. When Nginx is
behind a load balancer, configure Nginx real-IP handling only for that
load-balancer's trusted IP ranges and use the Nginx-to-backend peer address in
Uvicorn's allow list.
