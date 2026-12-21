# PA2 — Project Plan, Requirements and Design

Locker Management System (Lockera). Team: Murat Bekzat Gizatuly, Amanbek Nazarbek Toleubekuly, Sandybaev Daniyal Gabitovich, Timur Imbergenov. Group SE-2401. Supervisor: Latuta Konstantin Nikolayevich. Repository: https://github.com/b3mug1/Diploma-AITU

| Component | File |
|---|---|
| A. Software requirements specification | [A-srs.md](A-srs.md) |
| B. Product backlog | [B-backlog.md](B-backlog.md), [backlog.csv](backlog.csv) (import into YouTrack) |
| C. Risk register | [C-risk-register.md](C-risk-register.md) |
| D. Architecture diagrams | [D-architecture.md](D-architecture.md), [diagrams/](diagrams/) |
| E. Architecture decision records | [E-decision-records.md](E-decision-records.md) |
| F. Proof of concept | [F-proof-of-concept.md](F-proof-of-concept.md), [`backend/tests/test_access_matrix.py`](../../backend/tests/test_access_matrix.py) |
| G. Effort estimate and sprint plan | [G-plan.md](G-plan.md) |
| H. Traceability table | [H-traceability.md](H-traceability.md) |
| I. Standards mapping and AI Use Statement | [I-standards-and-ai.md](I-standards-and-ai.md) |

## Run the proof of concept

From the repository root, with Python 3.11+ installed:

```powershell
cd backend
python -m pip install -r requirements-dev.txt
python -m pytest -q tests/test_access_matrix.py
```

Expected result: `6 passed`.

## Design review (7 minutes)

| Member | Decision record | Risk |
|---|---|---|
| Murat Bekzat Gizatuly | ADR-1 Access control | R-1 Process owner not available |
| Amanbek Nazarbek Toleubekuly | ADR-2 Database and migrations | R-2 Rules change |
| Sandybaev Daniyal Gabitovich | ADR-3 Sessions and tokens | R-9 Scope creep |
| Timur Imbergenov | ADR-4 Hosting and deployment | R-3 Shared server fails |
