# Demo script for the defence (about 10 minutes)

Use the live site https://locker.b3mug1.dev or a local copy with synthetic data. Keep three browser windows or profiles: administrator, student, technician. Have a phone ready for the QR part.

## 0. Opening (1 min)

Problem: lockers, assignments and repairs were tracked by hand. Goal: one system where the administrator keeps the registry, students see their own locker and report faults, technicians get a queue. Show the splash and sign-in page, switch the language (ru / kk / en) and the theme.

## 1. Administrator (3 min)

1. Sign in. Dashboard: totals, statuses donut.
2. **Lockers**: search, filters, table and cards, open a locker. Mention CSV import and export with formula-injection protection.
3. **Students** and **Assignments**: assign a free locker to a student; show the *Due date* column (end of the academic year) and the *Overdue* mark. Transfer an assignment, end several at once.
4. **Reports**: the 12-month chart, resolved requests and average repair time, share of occupied lockers per location, repair statuses.
5. **Audit history**: the assignment just made, with before and after.
6. **Accounts**: create a student account; passwords are shown once and stored only as hashes.

## 2. Student (2 min)

1. Sign in as the student: own locker card, *Due date*, the guide.
2. Report a fault: pick the locker, describe it, send.
3. Notifications: show the due date reminder (30, 7, 1 days before, and once after).
4. Show that other lockers and other students are not reachable (the API answers 404).

## 3. Technician (1 min)

Sign in: only the requests assigned to them. Back in the administrator window assign the new request to this technician; in the technician window press *Start work*, then *Finish repair* with a description. The student gets a notification and can confirm or reopen within 7 days.

## 4. QR codes (1.5 min)

1. Administrator, **Lockers**, *QR stickers*: print preview of the sheet.
2. On the phone, scan a sticker with the camera or with the scan button in the app: the student gets the repair form for their own locker, the administrator gets the locker in the registry. A foreign locker is refused.
3. Explain that a sticker holds only a link; access still needs a sign-in.

## 5. Engineering (1.5 min)

Architecture and ER diagram (`docs/architecture.md`, `docs/database.md`). Tests: backend pytest including PostgreSQL, frontend Vitest, Playwright end-to-end (`npm run test:e2e`), load test (`backend/loadtest/run.py`). Docker Compose, Caddy, AWS EC2, GitHub Actions, rollback-ready deployment with a database dump.

## Likely questions

| Question | Answer |
|---|---|
| Why no mobile app? | The interface is responsive and installs nothing; a native app was postponed because the browser covers scanning and notifications for this scope. |
| How are roles protected? | Every route checks the role on the server from the session; hiding buttons is only cosmetic. |
| What happens at the end of the year? | Assignments become overdue and the student is reminded; the administrator ends them in bulk. Nothing is ended automatically. |
| Why are reminders not sent by email? | There is no scheduler or mail service; reminders are in-app notifications created when the student opens the app. |
| What if a QR sticker is photographed? | It contains only the locker number link; without signing in it opens nothing. |
