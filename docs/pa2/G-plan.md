# G. Effort estimate and sprint plan

Uses the available hours of the Project Sketch (Sketch 6). Plan date: 21 December 2026.

## Available hours

This is the plan of the Capstone Project team. Murat Bekzat, Amanbek Nazarbek and Sandybaev Daniyal also write the graduation thesis on this system; Timur Imbergenov takes part in the Capstone Project only. Writing the thesis text is not part of this plan, and the hours below are the hours each member gives to the Capstone Project.

| Team member | Role | Hours per week |
|---|---|---|
| Murat Bekzat Gizatuly | Backend Developer / Team Lead | 12 |
| Amanbek Nazarbek Toleubekuly | Backend Developer / DevOps | 10 |
| Sandybaev Daniyal Gabitovich | Frontend Developer / QA | 10 |
| Timur Imbergenov | Deployment and operations support, pilot support, manual testing (no feature code) | 6 |
| **Team total** | | **38** |
| Reserve for meetings, reviews and risk R-6 (20 %, rounded) | | −8 |
| **Plannable** | | **30 per week = 60 per 2-week sprint** |

Weeks with exams or the MTR are planned at half capacity for the exam week.

## Calendar assumptions

The course calendar for spring 2027 has not been published yet. The plan uses these dates and will be corrected when the official dates are known:

| Milestone | Date (assumed) |
|---|---|
| PA2 design review | week of 21 December 2026 |
| Winter break, no sprint | 28 December 2026 – 10 January 2027 |
| Scope freeze (risk R-2) | 16 April 2027 |
| **MTR (mid-term review)** | **5 March 2027** |
| **Final defense** | **28 May 2027** |

## Must items against capacity

- Remaining Must work (B-02, B-09, B-18, B-19): **41 h** (see [B-backlog.md](B-backlog.md)).
- Remaining Should work (B-26, B-27): **8 h**.
- Capacity from 11 January to 28 May 2027: 7 full sprints × 60 h + S4 45 h + S9 30 h + S10 30 h = **525 h**.

The MVP work is 8 % of the capacity, so **no scope reduction is needed**. The rest of the capacity goes to the evaluation that the charter requires (baseline, pilot, SC1–SC4), to operations and testing, and to the Capstone reports and defense. The planned total is 305 h, which leaves 220 h (42 %) unplanned for risks R-1, R-2 and R-6 and for changes requested at the MTR.

## Sprint plan

| Sprint | Dates | Goal | Backlog items and tasks | Estimate, h | Capacity, h |
|---|---|---|---|---|---|
| S1 | 11–24 Jan 2027 | SC4 can be measured | B-18 median time to assignment (8, Murat), B-02 re-check (1, Murat), B-09 PostgreSQL re-run (2, Nazarbek), baseline questionnaire and meeting with the process owner (12, Daniyal; R-1), server health check and backup check procedure (6, Timur; R-3), manual test scenarios for the three roles (6, Timur) | 35 | 60 |
| S2 | 25 Jan – 7 Feb | Pilot is ready | B-26 load test on PostgreSQL copy (6, Nazarbek), B-27 restore drill (2, Nazarbek), pilot protocol and consent form (10, Daniyal; R-8), recruit 9 participants (6, Daniyal + Timur; R-5), B-19 preparation (6, Murat), pilot environment set-up and health check (6, Timur; R-3) | 36 | 60 |
| S3 | 8–21 Feb | Pilot is run | B-19 pilot sessions (14, Daniyal + Murat), server check and session support (8, Timur; R-3), results analysis (6, Daniyal), fixes from the pilot (16, Nazarbek + Murat) | 44 | 60 |
| S4 | 22 Feb – 7 Mar | **MTR on 5 Mar** | B-19 SC1 report (4, Daniyal), SC4 comparison with the baseline (8, Murat), MTR report, slides and rehearsal (12, all), regression run before the MTR demo (4, Timur) | 28 | 45 |
| S5 | 8–21 Mar | MTR feedback applied | Changes requested at the MTR (20, Murat + Nazarbek), usability fixes from the pilot (8, Daniyal), regression run of the changes (6, Timur) | 34 | 60 |
| S6 | 22 Mar – 4 Apr | Second evaluation | SC2 and SC3 scenario runs on the production copy (16, Daniyal + Nazarbek), evaluation write-up for the Capstone report (10, Murat), second restore drill and backup check (4, Timur; NFR-9) | 30 | 60 |
| S7 | 5–18 Apr | Release candidate; scope freeze 16 Apr | Bug fixes only (10, Nazarbek), Capstone final report draft (16, Murat + Daniyal), manual acceptance run of all Must requirements (8, Timur) | 34 | 60 |
| S8 | 19 Apr – 2 May | Report reviewed | Corrections from the supervisor (12, Murat + Daniyal), fixes from the acceptance run (8, Nazarbek), release deployment and backup check (4, Timur) | 24 | 60 |
| S9 | 3–16 May | Defense materials (exam period) | Defense slides (12, Murat), demo script and demo data (6, Timur), rehearsal (6, all) | 24 | 30 |
| S10 | 17–28 May | **Final defense on 28 May** | Demo set-up and health check (4, Nazarbek + Timur), final rehearsal (6, all), final submission (6, Murat) | 16 | 30 |
| **Total** | | | | **305** | **525** |

Every sprint estimate is below its capacity. Owners of each task are named in brackets.
