# I. Standards mapping and AI Use Statement

The mapping is based on the public overviews of the standards (ISO Online Browsing Platform abstracts and the IEEE overview pages), not on the full purchased texts.

## ISO/IEC/IEEE 29148:2018 — requirements engineering

| Guidance of 29148 | How the SRS follows it | Example |
|---|---|---|
| A requirement is **necessary** and traceable to a stakeholder need | Each requirement names the user type or charter criterion it serves; H links it to backlog, component and test | FR-22 → SC4 |
| A requirement is **unambiguous** and **singular** | One "shall" statement per row; vague words replaced by numbers | NFR-3: "5 failed attempts within 60 seconds" instead of "secure login" |
| A requirement is **verifiable** | Every row has an acceptance criterion a test can pass or fail and a test identifier | NFR-1 → TC-20, TC-21 |
| A requirement is **feasible** | Must items are checked against the team's capacity (G) | 41 h remaining vs 525 h |
| Requirement **attributes**: identifier, priority, rationale, verification method | ID, type, MoSCoW priority, acceptance criterion, test ID | All rows of A-srs.md |
| The set is **complete** and **consistent** | Sketch 1 goals are mapped to requirements; one traceability table | Coverage line in A-srs.md |

## ISO/IEC/IEEE 42010:2022 — architecture description

| Concept of 42010 | Where it appears |
|---|---|
| **Stakeholders and concerns** | Students (own data only), administrators (records, audit), technicians (assigned repairs), supervisor and process owner (approved rules, personal data); concerns appear as NFR-1–NFR-9 |
| **Viewpoints and views** | Context view (Fig. 1), container view (Fig. 2), component view (Fig. 3), behaviour view (Fig. 4), information view (Fig. 5), all in C4 or UML notation |
| **Correspondence** between views | The same names in all diagrams and in the code (`backend`, `app.core.security`, `repair_requests`); traceability table H |
| **Architecture rationale** | Decision records ADR-1 … ADR-4, each with options, reasons tied to requirement IDs, and costs |

## Check of national requirements (with the supervisor)

| Document | Why it applies | Result for the project |
|---|---|---|
| Law of the Republic of Kazakhstan "On Personal Data and Their Protection" (No. 94-V, 21 May 2013) | The system stores students' names, student codes and locker assignments | Development and tests use synthetic data only; the pilot needs written consent of participants (risk R-8); real student data only after approval of the university. For priority allocation (FR-21) the system keeps only the benefit category, GPA and an activity flag, visible to administrators only; supporting documents (for example of disability) stay with the dean's office and are not uploaded |
| Law of the Republic of Kazakhstan "On Informatization" (No. 418-V, 24 November 2015) | Information systems that process data of an organisation | The prototype is a student project and not a state information system; it is not connected to university systems (MVP scope) |
| AITU rules for graduation projects | Format and originality of the thesis | Followed through the course templates |

**Record of the check.** Checked with the supervisor, Latuta Konstantin Nikolayevich: date __________, result __________, signature __________.
*(To be filled in by the team at the meeting with the supervisor; the table above is the team's proposal for that meeting.)*

## AI Use Statement

The team used Claude (Anthropic), an AI assistant, during PA2 for:

- drafting the text of the components A–I from the team's earlier documents (PA1, Project Sketch, pre-defence report) and from the repository;
- writing the proof-of-concept test `backend/tests/test_access_matrix.py` and generating the SVG diagrams;
- implementing the priority allocation (FR-21: `backend/app/api/allocations.py`, migration 0008, the administrator dialog and their tests) from the allocation order given by the team;
- checking consistency between requirements, backlog, tests and diagrams.

Before submission each team member must read the components, run the tests and confirm this statement; the team is responsible for the content. Tests reported in F were run on 21 Dec 2026 with the AI tool. All figures that come from outside sources (salary rate, server price) are listed with their source in C-risk-register.md. No personal data of real students was given to the AI tool.
