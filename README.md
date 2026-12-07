# NeoMBS – Office Attendance Tracker

A responsive single-user attendance tracker for Ground-floor office entry/exit and 3rd-floor presence. All displayed dates and swipe times use **Asia/Kolkata (IST)**. The user interface displays time in **12-hour AM/PM format**; timestamps are stored internally in an unambiguous 24-hour format for accurate calculations.

## Run locally

Open `index.html` in a modern browser, or run a static server:

```bash
npx serve .
```

## Deploy to Vercel

1. Import `Nshravankumar4/NeoMBS` into Vercel.
2. Select **Other** as the framework preset if prompted.
3. Keep build and output settings at their static-site defaults.
4. Deploy. New commits to the connected branch should trigger a deployment.

## Attendance rules

- Office presence: sum of each valid `G IN → G OUT` session; daily target **9 hours**.
- 3rd-floor presence: sum of each valid `3 IN → 3 OUT` session; daily target **8 hours**.
- Break/away-from-3rd-floor time = office presence minus 3rd-floor presence. Time outside the office is not counted as break.
- A user must be inside the office before `3 IN`; a 3rd-floor session must be closed with `3 OUT` before `G OUT`.
- Multiple valid office and 3rd-floor sessions are supported each day.
- Swipe actions capture the current time; manual entries let the user add or edit a missed swipe at its original date/time.
- Duplicate or invalid chronological sequences are rejected.
- Calendar, selected-day history, weekly/monthly/all-date reports, live session duration, remaining target time, a projected exit-time estimate, Excel export, JSON backup/restore and a local edit/delete audit trail are included.
- The projected exit time is an estimate: it assumes the user can continue or start working on the 3rd floor immediately. When outside the office, it is explicitly conditional on entering now.

## Data storage and security limitations

- This deployment is a **browser-local version**. Attendance and audit data are stored in this browser's localStorage.
- It does not yet include account login, Supabase/PostgreSQL cloud storage, cross-device synchronization, server-side backups, or tamper-resistant audit history.
- Browser data can be cleared by the user or browser. Download JSON backups and Excel reports regularly.
- Do not treat this local-only version as an official or tamper-proof attendance system.
- A production multi-device version needs a Supabase project, authentication, database schema, row-level security policies, and configured environment variables before those features can be enabled.

## Files

- `index.html` – application UI and logic
- `vercel.json` – static Vercel routing configuration
