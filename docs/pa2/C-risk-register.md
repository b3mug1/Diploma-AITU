# C. Risk register

Expands the three risks of the Project Sketch (Sketch 3) into a full register. Date of assessment: 21 December 2026.

## Rates and prices used

| Rate | Value | Source |
|---|---|---|
| Labour cost of one team hour | **1 800 KZT/h** | hh.kz, Astana, search "junior python" with salary, 21 Dec 2026: vacancy 140370405 "Junior Fullstack-разработчик (Python, JavaScript)", 250 000–350 000 KZT per month net. Midpoint 300 000 KZT ÷ 168 working hours per month = 1 786 KZT/h, rounded to 1 800 KZT/h. One vacancy is a narrow sample; the rate is reviewed at the MTR. |
| Separate server for the pilot | **0.024 USD/h** | AWS Price List API (`pricing:GetProducts`), EC2 `t3.small`, Linux, on-demand, EU (Frankfurt), queried 21 Dec 2026. One month = 730 h → 17.52 USD. |

Probability is the team's estimate for the period until the final defense. Impact is the lost or extra work in hours (and money where stated). **Exposure = probability × cost impact.** Impact level: Low < 15 h, Medium 15–30 h, High > 30 h.

## Register

| ID | Risk | Cause | Consequence | Probability | Impact | Exposure (calculation) | Owner | Response |
|---|---|---|---|---|---|---|---|---|
| R-1 | Process owner and role representatives are not available in time (schedule) | Staff are busy in session and exam weeks; the current process is not written down | Baseline for SC4 and RQ2 cannot be documented; pilot slips by two weeks or more | 50 % | High: 40 h = 72 000 KZT | 0.50 × 40 h × 1 800 = **36 000 KZT** | Murat Bekzat | Mitigate (plan below) |
| R-2 | Allocation rules or role permissions change after confirmation (scope) | Rules and permissions are still provisional (PA1) | Endpoints, constraints, migrations and tests must be reworked | 40 % | Medium: 25 h = 45 000 KZT | 0.40 × 25 h × 1 800 = **18 000 KZT** | Amanbek Nazarbek | Mitigate (plan below) |
| R-9 | Scope creep from features outside the MVP | The team keeps adding interface features (redesign, themes, languages in Dec 2026) while Must items B-18 and B-19 wait | Pilot and SC4 report are late; MTR shows features without evaluation | 50 % | Medium: 20 h = 36 000 KZT | 0.50 × 20 h × 1 800 = **18 000 KZT** | Sandybaev Daniyal | Avoid (plan below) |
| R-5 | Too few pilot participants | The PA1 survey got only 8 answers; participation is voluntary | SC1 cannot be measured with 9 participants | 40 % | Medium: 16 h = 28 800 KZT | 0.40 × 16 h × 1 800 = **11 520 KZT** | Sandybaev Daniyal | Mitigate: recruit through the group curator; book sessions two weeks ahead; allow remote sessions |
| R-6 | A team member is unavailable for a sprint | Illness, exams or other courses | One member's sprint work (about 20 h) moves to later sprints | 30 % | Medium: 20 h = 36 000 KZT | 0.30 × 20 h × 1 800 = **10 800 KZT** | Murat Bekzat | Accept with buffer: 20 % of capacity is not planned; items have a second person who knows the code |
| R-8 | Handling of students' personal data is not approved | The Law of the Republic of Kazakhstan "On Personal Data and Their Protection" requires a legal basis and consent; the university has not confirmed it | Pilot must wait; consent forms and data fields must be changed | 25 % | Medium: 24 h = 43 200 KZT | 0.25 × 24 h × 1 800 = **10 800 KZT** | Sandybaev Daniyal | Mitigate: pilot with synthetic data only; consent form checked with the supervisor in Sprint 2 |
| R-4 | A new endpoint leaks data of another user | A missing ownership filter in a new route (NFR-1) | SC2 fails; pilot results are invalid until fixed | 15 % | Medium: 20 h = 36 000 KZT | 0.15 × 20 h × 1 800 = **5 400 KZT** | Sandybaev Daniyal | Mitigate: the access-matrix test (proof of concept) runs in CI on every push |
| R-3 | The shared production server fails during the pilot (cost) | The EC2 instance and its Caddy proxy are shared with another project | Pilot sessions are repeated; a separate server may be rented for 3 months | 20 % | Low: 12 h = 21 600 KZT + 3 × 17.52 = 52.56 USD | 0.20 × 21 600 = **4 320 KZT** + 0.20 × 52.56 = **10.51 USD** | Timur Imbergenov | Mitigate: trigger — health check fails or the host is unreachable before a pilot session; action — Timur informs Nazarbek, restores from the latest backup (NFR-9) or moves the session; after two failures a separate t3.small is rented |
| R-7 | Production data is lost | Disk failure or an operator error on the server | Registries must be re-imported and checked | 5 % | High: 30 h = 54 000 KZT | 0.05 × 30 h × 1 800 = **2 700 KZT** | Amanbek Nazarbek | Mitigate: daily backup at 02:00, 7-day retention, restore verified in CI (TC-28) |

Total exposure: 117 540 KZT + 10.51 USD. Every risk has an owner; owners are spread over all four team members (R-3: Timur Imbergenov).

## Response plans for the three most serious risks

### R-1. Process owner and role representatives are not available (owner: Murat Bekzat)

- **Trigger:** no confirmed meeting with the process owner by **15 January 2027**, or two cancelled meetings in a row.
- **Action:** ask the supervisor to contact the process owner directly; collect the current process through a short written questionnaire to the dormitory/locker administrator and two technicians instead of a meeting; record what remains unconfirmed as a limitation in Section IX.
- **Fallback:** if there is still no baseline by **5 March 2027 (MTR)**, compare the prototype with the process described in the questionnaire and state that SC4 is measured against a reported, not an observed, baseline.

### R-2. Allocation rules or role permissions change (owner: Amanbek Nazarbek)

- **Trigger:** the process owner or supervisor asks for a rule or permission that differs from `docs/architecture.md` (Roles and access).
- **Action:** record the change as a new backlog item with its requirement; estimate it; if it does not fit the current sprint, move a Should or Could item out (never a Must item); write a hand-made Alembic migration and extend the access-matrix test before the change is merged.
- **Limit:** changes after **16 April 2027** go to "future work" in the Capstone report, not into the system.

### R-9. Scope creep from features outside the MVP (owner: Sandybaev Daniyal)

- **Trigger:** a sprint starts with an open Must item while a new Could item or an unplanned feature is in progress, or more than 20 % of a sprint's hours go to items that are not in the sprint plan.
- **Action:** stop the unplanned work at the next daily check, put it in the backlog as Could, and finish B-18 and B-19 first; the sprint review compares planned and actual items.
