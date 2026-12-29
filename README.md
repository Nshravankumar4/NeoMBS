
requirment 
I have entered 
9:00 am in group floor swipe and entry in to the office. 
9:00 am in 3rd floor entry work place.
12:00 pm exit 3rd floor work place.
12:30 pm exit ground floor. Including this out side time in office timings.
01:00 pm in entry group floor. 
01:00 pm in 3rd floor entry work place.
6:00 pm exit at 3rd floor 
6:00 pm exit at ground floor.

Note total howmany hours in 3rd floor.
Total how many hours in office: note including break and 3rd floor work time, must be 9 hours in the office.
8 hours must be in 3rd floor.
1 hours break: out side of 3 floor and ground floor and breaks.

If break taken more than 1 hours, i.e 1:15 where this 15m I need to cover. 

If I have taken 45m only break. And I have stayed in 3rd floor 8h 15m. That 15m will be coped to 1 hours break. I.e 45m+15m 1hour.
8hour in 3rd floor and 1 hours will be break.

Check the expected swip will be showing wrong check.and check some this is wrong calucations.





# NeoMBS – Personal Office Attendance Tracker

Next.js 15 + React + TypeScript + Google Sheets (via Google Apps Script) + Vercel. All business-day grouping and visible timestamps use **Asia/Kolkata**. The UI uses **12-hour AM/PM time**; stored timestamps remain ISO-8601 UTC.

## Features
- User ID / Password login with a signed `HttpOnly` session cookie. Credentials and signing secret must be configured; there are no default credentials.
- Live **Google Sheets** storage via Google Apps Script Web App (`Swipes`, `Daily Summary`, and `Audit Log` sheets updated automatically).
- Four swipe actions (`G IN`, `G OUT`, `3 IN`, `3 OUT`) with immediate timestamp capture.
- Chronological swipe validation and stale prior-day session protection.
- 9-hour office-span target, 8-hour third-floor target and a 1-hour break allowance; extra third-floor time offsets a shorter break and excess break extends the required span.
- Monthly calendar, selected-day history, weekly/monthly/all-date reports, manual entry/edit, and audit log.
- Local Excel workbook export (`NeoMBS-Attendance.xlsx`) in addition to the live Google Sheet.

## Setup (Google Sheets + Apps Script)
1. Open the Google Sheet where you want live attendance stored (or open **Extensions → Apps Script** from your Sheet).
2. Copy the entire contents of `google-apps-script/Code.gs` into your Apps Script editor (`Code.gs`) and save.
3. In **Apps Script → Project Settings → Script properties**, add `API_KEY` with a unique random value of at least 32 characters. Keep it private.
4. Click **Deploy → Manage deployments → Edit (pencil) → New version → Deploy**:
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Set all variables from `.env.example` in Vercel (and locally in `.env.local`). Use unique secrets; `GOOGLE_SCRIPT_API_KEY` must exactly match the Apps Script `API_KEY` property.
6. Install and run:
   ```bash
   npm install
   npm run dev
   ```

## Tests
Run `npm test`, `npx tsc --noEmit`, and `npm run build` before deployment.
