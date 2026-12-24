# A. Software Requirements Specification

Project: Locker Management System (Lockera), Astana IT University, group SE-2401.
Source: the rough requirements R1–R13 of the Project Sketch (Sketch 2), rewritten as testable requirements and supplemented.

Priorities use MoSCoW (Must, Should, Could, Won't). Items with the priority Must form the MVP (see [B-backlog.md](B-backlog.md)).
Test identifiers (TC-nn) are listed in the [test catalog](#test-catalog) at the end of this file; each points to an automated test in the repository or to a planned test.

Users (Sketch 1): **Student**, **Administrator**, **Technician**. Charter success criteria: SC1 task completion without help ≥ 90 %, SC2 100 % of cross-role attempts rejected, SC3 complete records in ≥ 95 % of repair scenarios, SC4 median time from submission to technician assignment compared with the current process.

## Functional requirements

| ID | Requirement | User / criterion | Priority | Acceptance criterion | Test ID |
|---|---|---|---|---|---|
| FR-1 | The system shall show a signed-in student every active assignment of that student with the locker number, location and due date. | Student, SC1 | Must | For a student with one active assignment, `GET /api/v1/assignments` returns exactly that assignment with a `due_date` equal to the next academic-year end (30 June by default); an ended assignment shows no due date. | TC-01, TC-31 |
| FR-2 | The system shall let a student create a repair request only for a locker that is assigned to that student. | Student, SC2 | Must | A request for the student's own locker returns 201; a request for another student's locker returns 403 or 404; a second open request for the same locker returns 409. | TC-02, TC-20 |
| FR-3 | The system shall show a student the current status of each of that student's repair requests and of no other request. | Student, SC3 | Must | `GET /api/v1/repairs` as student A lists A's requests with their status and contains no request of student B; `GET /repairs/{id}` of B's request returns 403 or 404. | TC-02, TC-20 |
| FR-4 | The system shall let a student confirm or reopen a resolved repair within 7 days of its resolution. | Student | Should | Confirmation succeeds once and a second confirmation returns 409; reopening returns the request to the same technician; after 7 days both actions return 409. | TC-03 |
| FR-5 | The system shall remind a student of the due date 30, 7 and 1 days before it and once after it. | Student | Should | With the clock set to each stage, exactly one reminder per stage is created; reading notifications twice creates no duplicate. | TC-04 |
| FR-6 | The system shall let an administrator import students and lockers from a CSV file and shall reject the whole file if any row is invalid. | Administrator | Must | A valid file creates every row; a file with one invalid row creates no row and no audit event and returns every row error. | TC-05 |
| FR-7 | The system shall refuse an assignment to a locker that has no free place (1 place for small and large lockers, 2 for medium shared lockers). | Administrator | Must | The second assignment to a full single locker and the third to a medium locker return 409; capacity counts only active assignments. | TC-06 |
| FR-8 | The system shall let an administrator transfer an active assignment to another locker in one operation. | Administrator | Should | After the transfer the old assignment is ended, a new one is active, one audit event and one student notification exist; a transfer into a full or maintenance locker returns 409 and changes nothing. | TC-07 |
| FR-9 | The system shall let an administrator end one or many assignments in one operation that succeeds or fails as a whole. | Administrator | Should | Ending a batch with one invalid assignment ends none of them; a valid batch ends all and frees their lockers. | TC-08 |
| FR-10 | The system shall keep every assignment, including ended and transferred ones, with its start and end dates. | Administrator, SC3 | Must | After a transfer and an end, the history of the locker lists all assignments with `started_at` and `ended_at`; no assignment row is deleted. | TC-09 |
| FR-11 | The system shall let an administrator assign an open repair request to one active technician, or move an assigned request to another one. | Administrator, SC4 | Must | Assigning to an active technician returns 200 and sets status `assigned`; assigning to an unknown or inactive user returns 422; re-assigning an in-progress request returns 409. | TC-02 |
| FR-12 | The system shall show a technician only the repair requests assigned to that technician. | Technician, SC2 | Must | Technician A's list contains only A's requests; reading technician B's request returns 403 or 404. | TC-02, TC-20 |
| FR-13 | The system shall let the assigned technician move a request from `assigned` to `in_progress` and then to `resolved` with a result text, and shall reject any other transition. | Technician, SC3 | Must | The valid sequence returns 200 at each step; resolving without a result returns 422; skipping `in_progress` returns 409. | TC-02 |
| FR-14 | The system shall open the role-specific screen of a locker from its QR code URL `/l/<locker number>` after sign-in. | Technician, Student, Administrator | Could | Opening `/l/A1` as a technician shows the queue filtered by locker A1; the URL alone gives no access without sign-in. | TC-10 |
| FR-15 | The system shall record every administrator change and every repair transition as an audit event with the state before and after the change. | Administrator, SC3 | Must | Each mutation creates one event with `before` and `after`; a mutation that fails leaves no event. | TC-11 |
| FR-16 | The system shall notify the student, the administrators and the assigned technician in the application when a repair request they are involved in changes status. | All roles, SC4 | Should | After creation, assignment and resolution, the expected users each have one new notification and no other user has one. | TC-02, TC-12 |
| FR-17 | The system shall let an administrator export students, lockers and assignments as CSV files protected against formula injection. | Administrator | Should | Each export returns `text/csv` for an administrator and 403 for other roles; a value starting with `=`, `+`, `-` or `@` is prefixed with `'`. | TC-13 |
| FR-18 | The system shall show administrators a summary of lockers, assignments and repairs by status and month. | Administrator | Could | The report counts each repair status correctly for a seeded data set and returns 403 to other roles. | TC-14 |
| FR-19 | The system shall let an administrator create, deactivate, reactivate accounts and reset passwords, and deactivation shall end the user's sessions. | Administrator | Must | A deactivated user's existing token returns 401 on the next request; a reactivated user can sign in again. | TC-15 |
| FR-20 | The system shall let users sign in with a username and password, sign out, and shall end a session after `SESSION_HOURS` (8 by default). | All roles | Must | Login returns a token; after logout or after the session expiry the token returns 401. | TC-16 |
| FR-21 | The system shall propose one free place for each student without a locker in priority order — 1) a benefit category (orphan, disability, large family, other), 2) GPA at or above a threshold chosen by the administrator (default 3.67), 3) active student, 4) everyone else; inside a group the student added to the registry first comes first — and shall create the assignments only after an administrator confirms them. | Administrator | Should | For seeded students of every group and N free places, the proposal lists the first N students in that order and changes nothing; confirming creates every chosen assignment in one transaction, and any conflict (full locker, student already housed) returns 409 with no assignment created; student and technician accounts get 403. | TC-33 |
| FR-22 | The system shall report the median time from repair submission to technician assignment for a chosen period. | Administrator, SC4 | Must | For a seeded set of requests with known times, the report returns the expected median in hours; requests never assigned are excluded and counted separately. | TC-30 (planned) |
| FR-23 | The system shall assign a new repair request automatically to the active technician with the fewest unfinished requests. | Technician, Administrator, SC4 | Should | With two active technicians without requests, three new requests go to the first, the second and the first technician and have status `assigned`; without an active technician the request stays `open`. | TC-34 |
| FR-24 | The system shall create accounts with random initial passwords for students who have no account and shall show each password only once. | Administrator | Should | For two students without accounts, one call returns two user names with different passwords and `Cache-Control: no-store`; sign-in with a returned password succeeds; a repeated call returns no accounts. | TC-35 |
| FR-25 | The system shall let a student cancel an own repair request until work on it starts. | Student | Should | Cancelling an own `open` or `assigned` request returns 200 and status `cancelled`; an `in_progress` request returns 409; a request of another student returns 404. | TC-36 |

## Non-functional requirements

| ID | Type | Requirement | Priority | Acceptance criterion | Test ID |
|---|---|---|---|---|---|
| NFR-1 | Security (access control) | The server shall reject every call to an administrator endpoint from a student or technician, and every call to a protected endpoint without a valid session. | Must | 100 % of administrator routes return 401, 403 or 404 to student and technician tokens, and 100 % of protected routes return 401 without a token; the route list is read from the application (30 administrator and 46 protected routes on 24 Dec 2026). | TC-20, TC-21 |
| NFR-2 | Security (data exposure) | No API response shall contain a password, password hash or session token, except the token returned once by login and the initial passwords returned once when student accounts are issued (FR-24). | Must | Every JSON GET response for the three roles contains none of the keys `password`, `password_hash`, `token`, `token_hash`. | TC-22 |
| NFR-3 | Security (brute force) | After 5 failed sign-in attempts for one username and client within 60 seconds, further attempts shall be refused for the rest of the window. | Must | The 6th attempt within 60 s returns 429 with `Retry-After`; a different client IP is not blocked. | TC-23 |
| NFR-4 | Performance | The main administrator list endpoints shall answer 20 concurrent users with a p95 latency of at most 500 ms and no errors over 10 s. | Should | `backend/loadtest/run.py --users 20 --seconds 10` reports p95 ≤ 500 ms and 0 errors for every endpoint (laptop result on 16 Dec 2026: p95 210–370 ms, 0 errors). | TC-24 |
| NFR-5 | Data integrity | Operations on several records (CSV import, transfer, bulk end) shall be atomic. | Must | When the last row of an import or the last item of a batch fails, the database and the audit log are unchanged. | TC-05, TC-08, TC-25 |
| NFR-6 | Concurrency | Two simultaneous assignments to the last free place of a locker shall result in exactly one assignment. | Must | On PostgreSQL, two parallel requests produce one 201 and one 409, and the locker has no more assignments than places. | TC-26 |
| NFR-7 | Usability | A first-time user shall complete the main task of the role without help. | Must | In the pilot with at least 9 participants (3 per role), at least 90 % of agreed tasks are completed without facilitator help (SC1). | TC-32 (planned) |
| NFR-8 | Localisation | Every interface text shall exist in Russian, Kazakh and English. | Could | The i18n test finds no key that is missing in any of the three languages. | TC-27 |
| NFR-9 | Recoverability | The production database shall be backed up daily and a backup shall be restorable. | Should | The backup timer runs at 02:00 Asia/Almaty and keeps 7 days; the CI job restores a fresh backup into an isolated database without errors (RPO ≤ 24 h). | TC-28 |

Coverage of Sketch 1 goals: student goals 1–5 → FR-1, FR-2, FR-3, FR-4, FR-5/FR-16; administrator goals 1–5 → FR-6, FR-7/FR-8/FR-9, FR-11/FR-23, FR-15, FR-17/FR-18; technician goals 1–4 → FR-12, FR-14, FR-13, FR-13.

Totals: 25 functional and 9 non-functional requirements.

## Test catalog

Paths are relative to the repository root. Backend tests run with `python -m pytest -q` from `backend/`.

| Test ID | Test |
|---|---|
| TC-01 | `backend/tests/test_due_dates.py::test_assignments_show_their_due_date_until_they_end`, `test_every_assignment_lasts_until_the_next_academic_year_end` |
| TC-02 | `backend/tests/test_repairs.py::test_repair_lifecycle_and_visibility` |
| TC-03 | `backend/tests/test_student_self_service.py::test_student_confirms_repair_once`, `test_student_returns_repair_to_the_same_technician`, `test_feedback_period_and_lost_locker` |
| TC-04 | `backend/tests/test_due_dates.py::test_student_is_reminded_once_per_stage`, `test_overdue_assignment_gets_one_final_notice` |
| TC-05 | `backend/tests/test_registry.py::test_csv_success`, `test_invalid_csv_is_atomic`, `test_import_late_conflict_rolls_back_all_rows_and_audit` |
| TC-06 | `backend/tests/test_models_security_activity.py::test_locker_capacity`, `backend/tests/test_registry.py::test_locker_location_type_and_shared_capacity` |
| TC-07 | `backend/tests/test_transfer_and_seed.py::test_transfer_assignment_happy_path_audit_and_notification`, `test_transfer_rejects_duplicate_student_on_shared_target_and_maintenance_target` |
| TC-08 | `backend/tests/test_bulk_assignments.py::test_bulk_end_assignments_is_atomic_and_obeys_repair_rules` |
| TC-09 | `backend/tests/test_registry.py::test_edits_preserve_history_account_and_status` |
| TC-10 | `frontend/src/dashboards/TechnicianDashboard.test.jsx`: "filters the queue by status and searches by locker number or text"; the `/l/<number>` entry is checked by hand in the demo script (`docs/demo-script.md`) |
| TC-11 | `backend/tests/test_audit_snapshots.py` (all three tests) |
| TC-12 | `backend/tests/test_models_security_activity.py::test_activity_helpers_create_scoped_notifications` |
| TC-13 | `backend/tests/test_exports.py` (admin-only and formula-injection tests) |
| TC-14 | `backend/tests/test_insights.py::test_repair_report_counts_all_statuses_and_requires_admin`, `backend/tests/test_trends.py` |
| TC-15 | `backend/tests/test_auth.py::test_accounts_permissions_and_deactivation`, `test_admin_reactivation_and_password_reset`, `backend/tests/test_insights.py::test_deactivation_revokes_student_session` |
| TC-16 | `backend/tests/test_auth.py::test_login_logout_and_expiry` |
| TC-20 | `backend/tests/test_access_matrix.py::test_every_admin_route_rejects_other_roles`, `test_students_and_technicians_cannot_reach_foreign_records` (proof of concept) |
| TC-21 | `backend/tests/test_access_matrix.py::test_every_protected_route_rejects_anonymous_calls`, `test_route_inventory_is_not_empty` (proof of concept) |
| TC-22 | `backend/tests/test_access_matrix.py::test_no_response_exposes_password_or_token_material` (proof of concept) |
| TC-23 | `backend/tests/test_security_hardening.py::test_login_rate_limits_repeated_failures_by_username_and_ip`, `test_login_rate_limit_isolates_distinct_forwarded_ips_for_other_users` |
| TC-24 | `backend/loadtest/run.py` (manual run on a staging copy, not production) |
| TC-25 | `backend/tests/test_registry.py::test_duplicate_update_rolls_back_record_and_audit`, `backend/tests/test_insights.py::test_failed_mutation_does_not_leave_audit_event` |
| TC-26 | `backend/tests/test_postgres.py::test_competing_assignments_and_repair` (runs with `TEST_DATABASE_URL`, in CI) |
| TC-27 | `frontend/src/i18n/i18n.test.jsx` |
| TC-28 | `.github/workflows/verify.yml`, step "Verify scheduled backup and isolated PostgreSQL restore" |
| TC-30 | Planned: `backend/tests/test_insights.py::test_median_time_to_assignment` (Sprint 1) |
| TC-31 | `frontend/e2e/flows.spec.js`: "the student sees the locker and its due date" |
| TC-32 | Planned: usability pilot protocol, `docs/pa2/G-plan.md` Sprint 3 (manual test with participants; results in Sprint 4) |
| TC-33 | `backend/tests/test_allocations.py` (6 tests); `frontend/src/dashboards/AdminDashboard.test.jsx`: "proposes a priority allocation and confirms only the chosen students" |
| TC-34 | `backend/tests/test_automation.py::test_new_requests_go_to_the_least_loaded_technician` |
| TC-35 | `backend/tests/test_automation.py::test_students_without_accounts_get_one_with_a_working_password` |
| TC-36 | `backend/tests/test_student_self_service.py::test_student_cancels_only_own_request_before_work_starts` |
