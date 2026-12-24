# F. Proof of concept: cross-role access matrix

Implements the experiment planned in Sketch 4 for the riskiest technical part, the access-control layer `app.core.security` (★ in [D-architecture.md](D-architecture.md)).

## Technical question

Does every endpoint of the API keep data and actions inside the caller's role and ownership, including endpoints that will be added later? A single missing check fails SC2 and NFR-1, and ordinary feature tests do not notice it.

## Pass condition

- 100 % of administrator routes return 401, 403 or 404 to a student token and to a technician token;
- 100 % of protected routes return 401 without a token;
- a student or technician never sees, creates or changes a record of another user;
- no JSON response contains a password, password hash or token key.

Any single exception is a failure.

## Code and how to run it

- Test: [`backend/tests/test_access_matrix.py`](../../backend/tests/test_access_matrix.py).
- The test reads the list of routes from the FastAPI application and selects those that depend on `admin_user` or `current_user`, so a new endpoint is covered without editing the test. A guard test fails if this inventory becomes empty (this guard caught a real problem while the test was written: FastAPI 0.158 wraps included routers lazily, and the first version found 0 routes).
- Data: synthetic only — 2 students, 2 technicians, 2 lockers, one repair request per student, each assigned to a different technician.

Run from `backend/` (see the main README for setup):

```powershell
python -m pytest -q tests/test_access_matrix.py
```

## Result (24 December 2026)

| Test | Result |
|---|---|
| `test_route_inventory_is_not_empty` (30 administrator routes, 46 protected routes found) | passed |
| `test_every_admin_route_rejects_other_roles[student_a]` — 30 routes | passed |
| `test_every_admin_route_rejects_other_roles[tech_a]` — 30 routes | passed |
| `test_every_protected_route_rejects_anonymous_calls` — 46 routes | passed |
| `test_students_and_technicians_cannot_reach_foreign_records` | passed |
| `test_no_response_exposes_password_or_token_material` | passed |

`6 passed` in about 9 s on a laptop (Windows 11, Python 3.15, SQLite). The whole backend suite with the new file: `170 passed, 6 skipped` (the 6 PostgreSQL tests are skipped without `TEST_DATABASE_URL` and run in CI).

**Verdict: pass.** 106 forbidden calls (30 + 30 + 46) were all rejected, and no foreign record or secret appeared.

## Effect on the design

- ADR-1 is kept: checks stay in the backend dependencies; no row-level security is added now.
- The test becomes part of CI (it runs with the existing `pytest` job), so risk R-4 is controlled on every push.
- Limitation: a route that does not use the `current_user`/`admin_user` dependencies at all would not appear in the inventory. New routes must use them; reviewers check this rule (AGENTS.md).
