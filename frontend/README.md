# Lockera frontend

React 18 + Vite interface for the three project roles. The backend API remains
the authority for authentication and permissions.

## Role features

- **Administrator:** manage student and locker registries, edit student and locker
  records (including block, floor, and locker type), import registries from UTF-8
  CSV with row-level error reporting, export students, lockers, and assignments as
  CSV, assign a free locker to a student from the locker map using a searchable
  student picker, create assignments, transfer an active assignment to another
  available locker, end several active assignments in one confirmed action, view
  and close repair requests, assign technicians, and create or deactivate user
  accounts, reactivate them, and reset another user's password.
- **Student:** view current and previous locker assignments, submit a repair
  request for an assigned locker, and track personal requests and outcomes.
- **Technician:** view assigned repair requests, filter the queue by status
  (all, waiting, in progress, resolved) and search by locker number or text, see
  requests grouped by locker block and floor, read the student's reopening
  comment on returned requests, mark a repair as in progress, and record the
  resolution when work is complete using large phone-friendly buttons and
  one-tap result templates. A **Completed** tab lists finished work by week,
  month, or all time with dates, results, and how the student reacted
  (confirmed, returned with a comment, still able to answer, or no answer). When
  `VITE_ADMIN_CONTACT` (a phone number or email address) is set at build time,
  active cards also show a call/write-to-admin button; the API carries no admin
  contact, so without it the button is hidden.
- **All roles:** change their own password after entering the current password.
  Password changes end all sessions and require a new sign-in.
- **All roles:** view personal notifications with an unread counter in the
  navigation, filter unread messages, and mark notifications as read. Read status
  changes only after a successful API response, and the counter refreshes
  immediately.
- **Administrator:** view audit history with exact action and actor ID filters and
  `before`/`after` field diffs, the registry summary report, locker counts by
  location and status, and the repair report by status.

## Notifications, audit history, and reports

The shared navigation exposes Notifications to all signed-in roles. Audit History
and Reports are visible only to administrators and are mounted only when selected.
The existing bearer-token client is used for every request; backend permissions
remain authoritative. A 401 ends the current session, while other API errors are
shown with retry controls. New screens include loading, empty, and error states.

Notifications and audit history load all API pages in batches of 100 records.
Audit filters are submitted explicitly; action matching follows the backend's
exact-match semantics. Responses from obsolete filters are ignored. Summary,
location, and repair reports load and refresh independently, so a failure in one
does not hide the others. Reports display server-provided metrics without
calculating new reports.

| Screen | API |
| --- | --- |
| Notifications | `GET /notifications?unread_only=...` |
| Mark as read | `POST /notifications/{id}/read` |
| Audit history (admin) | `GET /admin/audit-events?action=...&actor_id=...` |
| Summary (admin) | `GET /admin/reports/summary` |
| Locations (admin) | `GET /admin/reports/locations` |
| Repair report (admin) | `GET /admin/reports/repairs` |
| Edit student (admin) | `PATCH /students/{id}` |
| Edit locker (admin) | `PATCH /lockers/{id}` |
| Import students (admin) | `POST /students/import` |
| Import lockers (admin) | `POST /lockers/import` |
| Export students (admin) | `GET /students/export` |
| Export lockers (admin) | `GET /lockers/export` |
| Export assignments (admin) | `GET /assignments/export?active_only=false` |
| Transfer assignment (admin) | `POST /assignments/{id}/transfer` |
| End assignments in bulk (admin) | `POST /assignments/end-bulk` |

All paths are relative to `/api/v1`.

## Registry editing and CSV import

Administrators edit students and lockers from the registry tables. Locker edits
expose `locker_number`, `location`, and the optional `block`/`floor`/`locker_type`
trio; the backend requires those three fields to be provided or cleared together,
and a shared locker type cannot be narrowed below its current number of active
assignments. Validation errors and duplicate conflicts are shown inside the edit
dialog without losing the entered values.

The Import CSV dialog sends the selected file as the raw request body with
`Content-Type: text/csv`. Students expect `student_code, full_name`; lockers
expect `locker_number` plus optional `location`, `block`, `floor`, and
`locker_type`. Imports are atomic and create-only: on `422`/`409` the dialog
renders the `row`, `field`, and `message` of every rejected row and no records
are saved. The backend limits files to 1 MiB and 1000 data rows.

## CSV export, assignment picker, and sessions

Each registry tab (lockers, students, assignments) has an **Экспорт CSV** button.
The file is requested with the bearer token, so exports keep the administrator
permission check, and is saved with the file name from the server's
`Content-Disposition` header; a failed export is reported in the dashboard
feedback.

The Assignments dialog searches students by name or code instead of scrolling one
long list. On the locker map, a free locker offers **Назначить**, which opens the
same dialog with that locker fixed. Only lockers currently available for
assignment are offered.

The session token is kept in `sessionStorage`, so a page reload keeps the user
signed in until the tab is closed. On startup the client restores the profile with
`GET /auth/me`; sign-out, an expired session, and a password change clear the
stored token.

## Assignment transfer and bulk termination

The Assignments table offers both administrator workflows. **Transfer** opens a
confirmation dialog that names the student and current locker and lists only
lockers the backend currently reports as available; it submits
`POST /assignments/{id}/transfer` with `target_locker_id`. **Bulk termination**
uses per-row checkboxes (plus a select-all control for the visible page) and
submits the selected IDs to `POST /assignments/end-bulk` after a confirmation
listing every affected student and locker. Either dialog can be cancelled without
sending a request. Conflicts such as a target locker becoming unavailable are
shown inside the open dialog, the registry is reloaded in the background, and a
successful operation refreshes the assignment and locker lists.

## Data refresh

After a successful write the administrator dashboard reloads only the lists that
write can change (for example, assignments and lockers after ending an
assignment). Changes made by other users to the remaining lists appear after
**Обновить**; a `409` conflict still reloads everything. The student and
technician dashboards reuse already loaded locker details after their own
writes.

## Frontend QA

Use Node.js 22.12+ (22.x) or 24.x for the test runner. CI uses Node.js 22.

```sh
npm ci
npm test
npm run build
```

Vitest and React Testing Library cover role dashboards (`AdminDashboard`,
`StudentDashboard`, `TechnicianDashboard`), authentication and password-change
dialogs, shared UI components, `useInsightResource` hook behavior, notifications,
read success/failure, unread filtering and the unread navigation counter,
empty/loading/error states, retries, audit filters, stale responses, and
`before`/`after` audit diffs, independent reports, role navigation, pagination,
session errors, registry editing, CSV import success and row-level failures, CSV
export requests and failures, assignment transfer and bulk termination
confirmation, cancellation, and conflict handling, session restoration and
clearing, searchable student selection and map assignment, repair report loading,
stale dialog error reset, and technician queue filters, search, grouping,
reopening comments, quick result templates, the admin contact link, and the
Completed tab (periods and student reaction).
Tests use synthetic API responses in jsdom. GitHub Actions runs the frontend
tests and production build alongside the backend and deployment checks
([`verify.yml`](../.github/workflows/verify.yml) and
[`pr-checks.yml`](../.github/workflows/pr-checks.yml)).

For manual integration QA, sign in with each role against a running backend:

1. Create an assignment as admin, transfer it to another free locker, then select
   it together with a second assignment and end both in one action. Confirm each
   confirmation dialog, cancel one of them first, and verify notifications appear
   for the affected students and can be marked read. Switch the unread filter and
   refresh. Confirm the navigation counter matches the unread notifications.
2. As admin, edit a student and a locker (including block, floor, and type),
   then import a small CSV twice: the first import succeeds, the second reports
   row-level duplicate errors and leaves the registry unchanged. Export the three
   registries and check that each CSV opens with the expected columns.
3. As admin, open Audit History, filter by `assignment.created` and the admin ID,
   then reset filters. Confirm the new events appear and edited records show
   `before`/`after` field changes.
4. Open Reports and compare totals, occupancy, locations, and repair status counts
   to registry changes.
5. As admin, open the locker map, pick a free locker, find a student by code, and
   assign the locker; then reload the page and confirm the session is restored.
6. Sign in as student and technician; confirm Notifications is available and
   administrative screens are absent. As technician, filter and search the queue,
   check the grouping by block and floor, and reopen a repair as the student to
   confirm the reopening comment appears on the technician card. On a phone-width
   screen, finish a repair with a quick template and open the Completed tab to
   see the dates and the student's reaction. The backend must
   reject direct admin API calls from these sessions with 403.
7. Verify empty states on a fresh database and retry after a simulated API failure.

## Local development

Start the API and create the initial administrator as described in
[`../backend/README.md`](../backend/README.md). Then run:

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to
`http://127.0.0.1:8000`; the API uses the `/api/v1` prefix. Run `npm run build`
to create a production bundle.

## Docker

From the repository root, configure `.env` and run `docker compose up --build -d`.
Nginx serves the built frontend and proxies API calls to the backend container.
For production, [`Dockerfile.prod`](Dockerfile.prod) packages a prebuilt `dist/`
bundle with Nginx behind Caddy in [`docker-compose.prod.yml`](../docker-compose.prod.yml).
The root README documents bootstrap, health checks, and shutdown commands.

The session token is kept in `sessionStorage` and is cleared on logout, session
expiry, or password change; closing the browser tab ends the session. Use
synthetic records during development; do not enter real student information in
this prototype.

## Languages

The interface is available in Kazakh, Russian and English. The choice is made on
the sign-in page or in the top bar and is kept in the browser; Russian is the
default. In code, write the Russian text as `t('…')` and add its Kazakh and
English versions to `src/i18n/translations.js`. API messages are translated in
`src/i18n/serverMessages.js`. A test fails when a translation is missing.

## Visual design

Shared building blocks live in `src/ui/`: ring charts, the locker map and door
art, loading skeletons and the opening animation. Motion uses
[Anime.js](https://animejs.com) and is skipped when the system asks for reduced
motion.

## Dark theme

The button next to the language switch (on phones, in the account menu) toggles the dark theme. Until a choice is made the theme follows the device; the choice is kept in the browser. Colors are tokens in `:root` and `:root[data-theme='dark']` in `src/styles/styles.css`: use them instead of literal colors.

## QR codes for lockers

A sticker holds the address `https://<site>/l/<locker number>` and nothing else, so it grants no access: the page still needs a sign-in and the backend still checks roles.

- Administrator: the **QR stickers** button on the lockers screen opens a printable sheet for the lockers in the current list.
- Everyone: the scan button in the top bar reads a sticker with the camera (HTTPS is required) or takes the number typed by hand. An administrator gets the locker found in the registry, a student gets the repair form for their own locker, a technician gets their queue filtered by the locker.
- Opening a sticker address with the phone camera does the same after sign-in.
- Encoding and decoding run in the browser (`qrcode`, `jsqr`); no backend changes.

## Assignment terms

Every assignment lasts until the end of the academic year, the same day for everyone (`ACADEMIC_YEAR_END`, `MM-DD`, default `06-30`, set on the backend). The API returns it as `due_date` for active assignments; students see it on their locker card and administrators in the assignments table with an *Overdue* mark. A student gets a notification at 30, 7 and 1 days before the date and one after it; nothing is ended automatically. Reminders are created when the student's notifications are read, once per stage.

## Analytics

The administrator's *Reports* screen starts with a 12-month chart of new assignments and repair requests (`GET /admin/reports/trends?months=12`, 1 to 24 months), the number of resolved requests and their average repair time. The locations report shows the share of occupied lockers per location. Charts are plain SVG (`src/ui/BarChart.jsx`).

