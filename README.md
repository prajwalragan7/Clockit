# CLOCKIT — Employee Time & Work Tracker

Front-end for the Phase 1 MVP described in *Employee Time & Work Tracker — Research Proposal*.
Stack per the proposal: **Next.js + React + TypeScript, Tailwind CSS (shadcn-style components), Recharts**.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

`npm run build` produces a production build; `npm run typecheck` runs TypeScript only.
Locally the data goes to a built-in database in `.data/` (sign in as `admin@dsrglobal.com` / `DSR@2026`).

**Putting it online (Vercel + Neon + Google Drive backups): see [DEPLOY.md](DEPLOY.md).**

## Signing in

`/login` has a **Member / Manager / Admin** switch (pre-select one with `/login?role=admin`), and each
role only accepts accounts of that role. People sign in with a **username** the admin sets when adding them
in Admin → Users (the first admin is `admin`, or `ADMIN_USERNAME`). Every account starts on the default password **DSR@2026** (`DEFAULT_PASSWORD` in
`lib/auth.ts`) and is asked to change it after signing in (profile menu → Change password). Admins can
reset someone back to the default in Admin → Users, which also signs them out everywhere.

| Role | Sees |
| --- | --- |
| Team member | Only their own dashboard, time, tasks, check-ins and timesheet — and can enter all of it |
| Manager | Their own work plus their direct reports: team dashboard, member drill-downs, approvals, reports |
| Admin & HR | Every member's dashboard, the company-wide hours graph, reports and administration |

Pages a role can't open show an access message (`canAccess` in `lib/auth.ts`). The server only sends
each person the data they may see and checks every change (`lib/reducer.ts`, `lib/server/repo.ts`).

## What's included (MVP scope)

| Proposal feature | Where |
| --- | --- |
| Company login | `/login` — role switch, email + password (passwords hashed with scrypt on the server) |
| Roles: Employee, Manager, Admin | Role-aware nav + views; switch user from the top-right menu |
| Projects & tasks, assignment with due date + estimate | `/tasks` — list & drag-and-drop board, assign dialog, task detail |
| Start/stop timer & manual entry | `/time` and the topbar timer pill |
| Daily check-in (done / today / blockers) + weekly plan | `/checkin` (managers also see team check-ins) |
| Weekly timesheet with manager approval | `/timesheets` — submit, lock, approve / request changes |
| Basic dashboards: hours, completion, overdue, workload, plan-vs-actual | `/dashboard`, `/team` |
| Estimated vs. logged time alerts | Dashboards, task list, reports (threshold set in Admin) |
| Automatic weekly summary, CSV/Excel export | `/reports` |
| Users, projects, settings, audit log | `/admin` (Admin only) |
| Privacy & transparency | `/privacy` — what is / isn't collected, permission matrix |

## Data

| Where | What |
| --- | --- |
| `lib/reducer.ts` | Every change (start timer, check-in, approve…) as one action with its permission checks. Runs in the browser for instant feedback and on the server for real |
| `app/api/*` | `state` (load), `action` (apply a change), `auth/*` (login, logout, password), `backup` + `google/*` + `cron/backup` (Google Drive backups) |
| `lib/server/db.ts` | Postgres: Neon via `DATABASE_URL`, or the built-in PGlite database in `.data/` when it isn't set |
| `lib/server/repo.ts` | Rows ↔ app data, first-run setup, and what each role is allowed to download |
| `lib/server/session.ts` | scrypt password hashes and the signed, HTTP-only session cookie |
| `lib/server/drive.ts` | Nightly JSON backup into a "CLOCKIT backups" folder in Google Drive (newest 30 kept) |

Records are stored in one `records` table (kind, id, jsonb data); `lib/types.ts` describes each kind.
Set `SEED_DEMO=1` before the first run to fill an empty database with the sample people and a year of data.
