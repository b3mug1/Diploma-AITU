# B. Product backlog

The backlog below is the ordered list that is entered on the YouTrack board of the project (`https://nazarbek.youtrack.cloud/agiles/204-1/current`). The same items are in [backlog.csv](backlog.csv) for import; every item title starts with its requirement identifier.

- Order: Must first, then Should, Could, Won't; inside a priority, by dependency.
- **MVP = all Must items** (B-01 … B-19).
- Estimate = total effort of the item in hours. Remaining = hours still needed on 21 Dec 2026 (most of the MVP already runs in the prototype; the remaining work is verification, the pilot and the SC4 report).
- Owner names the team member who is responsible for the item.

| # | Item | Req. | Priority | Estimate, h | Remaining, h | Status | Owner |
|---|---|---|---|---|---|---|---|
| B-01 | Sign in, sign out and session expiry | FR-20 | Must | 10 | 0 | Done | Murat Bekzat |
| B-02 | Account management with session revocation | FR-19 | Must | 12 | 1 | Done, re-check | Murat Bekzat |
| B-03 | Cross-role access matrix test (proof of concept) | NFR-1 | Must | 8 | 0 | Done (PA2) | Murat Bekzat |
| B-04 | No secrets in API responses | NFR-2 | Must | 3 | 0 | Done (PA2) | Murat Bekzat |
| B-05 | Login rate limit | NFR-3 | Must | 4 | 0 | Done | Amanbek Nazarbek |
| B-06 | Atomic CSV import of students and lockers | FR-6 | Must | 14 | 0 | Done | Amanbek Nazarbek |
| B-07 | Atomic multi-record operations | NFR-5 | Must | 6 | 0 | Done | Amanbek Nazarbek |
| B-08 | Assignment with capacity check | FR-7 | Must | 10 | 0 | Done | Murat Bekzat |
| B-09 | Concurrent assignment check on PostgreSQL | NFR-6 | Must | 8 | 2 | Done, re-run on production copy | Amanbek Nazarbek |
| B-10 | Assignment history | FR-10 | Must | 6 | 0 | Done | Murat Bekzat |
| B-11 | Student: own lockers and due date | FR-1 | Must | 8 | 0 | Done | Sandybaev Daniyal |
| B-12 | Student: create repair request for own locker | FR-2 | Must | 8 | 0 | Done | Sandybaev Daniyal |
| B-13 | Student: status of own requests | FR-3 | Must | 6 | 0 | Done | Sandybaev Daniyal |
| B-14 | Administrator: assign technician | FR-11 | Must | 6 | 0 | Done | Amanbek Nazarbek |
| B-15 | Technician: own queue only | FR-12 | Must | 6 | 0 | Done | Amanbek Nazarbek |
| B-16 | Technician: status transitions with result | FR-13 | Must | 10 | 0 | Done | Amanbek Nazarbek |
| B-17 | Audit events with before/after state | FR-15 | Must | 12 | 0 | Done | Murat Bekzat |
| B-18 | Report: median time to technician assignment | FR-22 | Must | 8 | 8 | To do | Murat Bekzat |
| B-19 | Usability pilot (9 participants) and SC1 measurement | NFR-7 | Must | 30 | 30 | To do | Sandybaev Daniyal |
| B-20 | Student: confirm or reopen resolved repair | FR-4 | Should | 12 | 0 | Done | Sandybaev Daniyal |
| B-21 | Due-date reminders | FR-5 | Should | 8 | 0 | Done | Murat Bekzat |
| B-22 | Assignment transfer | FR-8 | Should | 8 | 0 | Done | Sandybaev Daniyal |
| B-23 | Bulk end of assignments | FR-9 | Should | 8 | 0 | Done | Sandybaev Daniyal |
| B-24 | In-app notifications | FR-16 | Should | 8 | 0 | Done | Murat Bekzat |
| B-25 | CSV exports with formula protection | FR-17 | Should | 8 | 0 | Done | Sandybaev Daniyal |
| B-26 | Load test on a PostgreSQL staging copy | NFR-4 | Should | 6 | 6 | To do | Amanbek Nazarbek |
| B-27 | Daily backups and restore check | NFR-9 | Should | 8 | 2 | Done, restore drill on server | Amanbek Nazarbek |
| B-31 | Priority allocation: proposal and confirmation | FR-21 | Should | 16 | 0 | Done | Murat Bekzat |
| B-32 | Automatic assignment to the least loaded technician | FR-23 | Should | 6 | 0 | Done | Murat Bekzat |
| B-33 | Student accounts with one-time initial passwords | FR-24 | Should | 8 | 0 | Done | Murat Bekzat |
| B-34 | Student: cancel own request before work starts | FR-25 | Should | 4 | 0 | Done | Murat Bekzat |
| B-28 | QR stickers and scanner | FR-14 | Could | 10 | 0 | Done | Murat Bekzat |
| B-29 | Reports and trends | FR-18 | Could | 10 | 0 | Done | Murat Bekzat |
| B-30 | Russian, Kazakh and English interface | NFR-8 | Could | 12 | 0 | Done | Murat Bekzat |

## Summary

| Priority | Items | Estimate, h | Remaining, h |
|---|---|---|---|
| Must (MVP) | 19 | 175 | 41 |
| Should | 12 | 100 | 8 |
| Could | 3 | 32 | 0 |

The remaining Must work (41 h) is compared with the available hours in [G-plan.md](G-plan.md).
