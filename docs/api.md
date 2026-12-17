# API overview

Generated from the FastAPI schema (`app.openapi()`), grouped by area. Every path is under `/api/v1`. Interactive documentation (Swagger UI) is at `/docs` when `ENABLE_DOCS=true`. Except for `/health*` and `/auth/login`, every call needs `Authorization: Bearer <token>`; roles are checked on the server.

## Sign-in and accounts

| Method | Path | What it does |
|---|---|---|
| POST | `/auth/login` | Login |
| POST | `/auth/logout` | Logout |
| GET | `/auth/me` | Me |
| POST | `/auth/change-password` | Change Password |
| POST | `/users` | Create User |
| GET | `/users` | List users with search and filters |
| POST | `/users/{user_id}/deactivate` | Deactivate |
| POST | `/users/{user_id}/activate` | Activate |
| POST | `/users/{user_id}/reset-password` | Reset Password |

## Students

| Method | Path | What it does |
|---|---|---|
| GET | `/students/export` | Export students as CSV |
| POST | `/students` | Create Student |
| GET | `/students` | List and search students |
| PATCH | `/students/{student_id}` | Update Student |
| POST | `/students/import` | Import Students |

## Lockers

| Method | Path | What it does |
|---|---|---|
| GET | `/lockers/export` | Export lockers as CSV |
| POST | `/lockers` | Create Locker |
| GET | `/lockers` | List and filter lockers |
| GET | `/lockers/{locker_id}` | Read Locker |
| PATCH | `/lockers/{locker_id}` | Update Locker |
| PATCH | `/lockers/{locker_id}/status` | Update Locker Status |
| POST | `/lockers/import` | Import Lockers |

## Assignments

| Method | Path | What it does |
|---|---|---|
| GET | `/assignments/export` | Export assignments as CSV |
| POST | `/assignments` | Create Assignment |
| GET | `/assignments` | List assignments with filters |
| POST | `/assignments/{assignment_id}/end` | End Assignment |
| POST | `/assignments/{assignment_id}/transfer` | Transfer Assignment |
| POST | `/assignments/end-bulk` | End multiple active assignments |

## Repair requests

| Method | Path | What it does |
|---|---|---|
| POST | `/repairs` | Create Repair |
| GET | `/repairs` | List Repairs |
| GET | `/repairs/{repair_id}` | Read Repair |
| POST | `/repairs/{repair_id}/assign` | Assign Repair |
| PATCH | `/repairs/{repair_id}/status` | Transition Repair |
| POST | `/repairs/{repair_id}/cancel` | Cancel Own Repair |
| POST | `/repairs/{repair_id}/feedback` | Give Repair Feedback |

## Notifications

| Method | Path | What it does |
|---|---|---|
| GET | `/notifications` | List Notifications |
| GET | `/notifications/unread-count` | Number of unread notifications of the current user (`{"count": n}`) |
| POST | `/notifications/{notification_id}/read` | Read Notification |

## Student profile

| Method | Path | What it does |
|---|---|---|
| GET | `/profile` | Read Profile |
| POST | `/profile/correction` | Request Correction |

## Administrator: audit and reports

| Method | Path | What it does |
|---|---|---|
| GET | `/admin/audit-events` | List Audit Events |
| GET | `/admin/reports/summary` | Report Summary |
| GET | `/admin/reports/locations` | Report Locations |
| GET | `/admin/reports/repairs` | Report Repairs |
| GET | `/admin/reports/trends` | Report Trends |

## Health

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | Health |
| GET | `/health/ready` | Readiness |

## Search and total counts in lists

`GET /assignments` and `GET /repairs` accept an optional `q` search parameter
(case-insensitive, literal match; max 100 characters). Assignments match student
code/name and locker number/location; repairs match description, resolution and
locker number/location. Both lists return the same JSON array as before and add
an `X-Total-Count` response header with the number of rows matching all filters
(including `q`) before `offset`/`limit`. Visibility rules apply first, so students
and technicians only count their own records. Existing clients that ignore the
header are unaffected.

## Reassigning repairs

`POST /repairs/{repair_id}/assign` accepts requests in `open` and `assigned`
status. A request in `in_progress` can also be reassigned, but only when its
current technician is deactivated (`is_active=false`); its status is then reset
to `assigned`, the audit event records the `before`/`after` snapshots, and the new
technician and the reporting student are notified. An `in_progress` request of an
active technician still returns 409. Deactivating a user does not change their
repairs automatically.
