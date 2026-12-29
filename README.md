# NeoMBS – Personal Office Attendance Tracker

Next.js 15 + React + TypeScript + Google Sheets (via Google Apps Script) + Vercel. All business-day grouping and visible timestamps use **Asia/Kolkata**. The UI uses **12-hour AM/PM time**; stored timestamps remain ISO-8601 UTC.

## Features
- Live **Google Sheets** storage via Google Apps Script Web App (`Swipes`, `Daily Summary`, and `Audit Log` sheets updated automatically).
- Four swipe actions (`G IN`, `G OUT`, `3 IN`, `3 OUT`) with immediate timestamp capture.
- Server-side and client-side chronological swipe validation, including protection against duplicate and invalid sequences.
- 9-hour office-span target, 8-hour third-floor target and a 1-hour break allowance; extra third-floor time offsets a shorter break and excess break extends the required span.
- Live session duration, remaining target time and conditional expected-exit estimate.
- Monthly calendar, selected-day history, weekly/monthly/all-date reports.
- Manual missed-swipe entry/edit, confirmed deletion and audit logging.
- Local Excel workbook export (`NeoMBS-Attendance.xlsx`) in addition to the live Google Sheet.
- Responsive dashboard and dark/light preference toggle.

## Setup (Google Sheets + Apps Script)
1. Open the Google Sheet where you want live attendance stored (or open **Extensions → Apps Script** from your Sheet).
2. Copy the entire contents of `google-apps-script/Code.gs` into your Apps Script editor (`Code.gs`) and save.
3. Click **Deploy → Manage deployments → Edit (pencil) → New version → Deploy** (or **Deploy → New deployment → Web app**):
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Copy the Web App URL into `.env.local` (and Vercel Environment Variables) as `GOOGLE_SCRIPT_URL`:
   - `GOOGLE_SCRIPT_URL=https://script.google.com/macros/s/AKfycbwzB_uszljhQH0ytdEl9qfUEIbd0uGOtrH8iUm4xhabsrkYr-IZF0joV6WOePvBOyOPYg/exec`
5. Install and run:
   ```bash
   npm install
   npm run dev
   ```

## Attendance rules
- Every valid `G IN` / `G OUT` pair contributes to office presence (`G IN` allowed from `01:00 AM` inclusive to `11:00 PM` exclusive IST).
- Every valid `3 IN` / `3 OUT` pair contributes to third-floor presence.
- Third-floor time is a subset of the first-`G IN`-to-last-`G OUT` office span. The 1-hour break allowance is credited against time away from the 3rd floor; extra 3rd-floor time offsets break time.
- `3 IN` requires being inside the office; `G OUT` requires closing an active third-floor session first.
- Multiple sessions per day are supported. Daily sessions are grouped by the India calendar date (`Asia/Kolkata`).
- Manual time entry accepts `hh:mm AM/PM`, for example `01:30 PM`.

## Tests
Run `npm test` for attendance-engine unit tests. Run `npx tsc --noEmit` and `npm run build` before deployment. GitHub Actions runs these checks on pushes and pull requests.
