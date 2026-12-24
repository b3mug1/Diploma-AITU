# H. Traceability table

One row per requirement of [A-srs.md](A-srs.md). Architecture components use the names of [D-architecture.md](D-architecture.md) and of the code. Test IDs refer to the test catalog in A-srs.md.

| Requirement | Backlog item | Architecture component | Test ID |
|---|---|---|---|
| FR-1 | B-11 | `frontend` (StudentDashboard), `app.api.assignments`, `app.services.terms` | TC-01, TC-31 |
| FR-2 | B-12 | `frontend` (StudentDashboard), `app.api.repairs` | TC-02, TC-20 |
| FR-3 | B-13 | `app.api.repairs`, `app.core.security` | TC-02, TC-20 |
| FR-4 | B-20 | `app.api.repairs` | TC-03 |
| FR-5 | B-21 | `app.services.terms`, `app.services.activity` | TC-04 |
| FR-6 | B-06 | `app.api.registry_imports` | TC-05 |
| FR-7 | B-08 | `app.api.assignments`, `app.db.models` | TC-06 |
| FR-8 | B-22 | `app.api.assignments` | TC-07 |
| FR-9 | B-23 | `app.api.assignments` | TC-08 |
| FR-10 | B-10 | `app.api.assignments`, `db` | TC-09 |
| FR-11 | B-14 | `app.api.repairs` | TC-02 |
| FR-12 | B-15 | `app.api.repairs`, `app.core.security` | TC-02, TC-20 |
| FR-13 | B-16 | `frontend` (TechnicianDashboard), `app.api.repairs` | TC-02 |
| FR-14 | B-28 | `frontend` (QR scanner, `/l/<number>` route) | TC-10 |
| FR-15 | B-17 | `app.services.audit`, `db` | TC-11 |
| FR-16 | B-24 | `app.services.activity`, `app.api.insights` | TC-02, TC-12 |
| FR-17 | B-25 | `app.api.exports` | TC-13 |
| FR-18 | B-29 | `app.api.insights` | TC-14 |
| FR-19 | B-02 | `app.api.auth` | TC-15 |
| FR-20 | B-01 | `app.api.auth`, `app.core.security` | TC-16 |
| FR-21 | B-31 | `app.api.allocations`, `app.api.assignments`, `frontend` (AdminDashboard) | TC-33 |
| FR-22 | B-18 | `app.api.insights` | TC-30 (planned for Sprint 1; the test is written together with the feature) |
| FR-23 | B-32 | `app.api.repairs`, `app.services.activity` | TC-34 |
| FR-24 | B-33 | `app.api.auth`, `app.core.security`, `frontend` (AdminDashboard) | TC-35 |
| FR-25 | B-34 | `app.api.repairs`, `frontend` (StudentDashboard) | TC-36 |
| NFR-1 | B-03 | `app.core.security` ★ | TC-20, TC-21 |
| NFR-2 | B-04 | `app.core.security`, `caddy` (TLS) | TC-22 |
| NFR-3 | B-05 | `app.core.security` | TC-23 |
| NFR-4 | B-26 | `backend`, `db` | TC-24 |
| NFR-5 | B-07 | `app.services.audit`, `app.api.registry_imports`, `app.api.assignments` | TC-05, TC-08, TC-25 |
| NFR-6 | B-09 | `app.api.assignments`, `db` | TC-26 |
| NFR-7 | B-19 | `frontend` | TC-32 (planned usability pilot, Sprint 3) |
| NFR-8 | B-30 | `frontend` (i18n) | TC-27 |
| NFR-9 | B-27 | `db`, `migrate`, `deploy/backup-postgres.sh` | TC-28 |

## Empty cells

- There are no empty cells. TC-30 (FR-22) and TC-32 (NFR-7) are planned tests: TC-30 is written together with FR-22 in Sprint 1, and TC-32 is the usability pilot in Sprint 3 (see G-plan.md).

## Every component serves a requirement

| Component | Requirements |
|---|---|
| `caddy` | NFR-2 |
| `frontend` | FR-1, FR-2, FR-13, FR-14, FR-21, FR-24, FR-25, NFR-7, NFR-8 |
| `backend` / `app.main` | all requirements through its routers |
| `migrate` | NFR-9, FR-10 |
| `db` | FR-10, FR-15, NFR-4, NFR-6, NFR-9 |
| `app.core.security` | FR-3, FR-12, FR-20, NFR-1, NFR-2, NFR-3 |
| `app.api.students`, `app.api.lockers` | FR-6, FR-7 |
| `app.api.profile` | FR-1 |
| `app.api.allocations` | FR-21 |
| other `app.api.*` and `app.services.*` modules | listed in the table above |
