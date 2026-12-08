# NeoMBS – Personal Office Attendance Tracker

Next.js 15 + React + TypeScript + Supabase + Vercel. All business-day grouping and visible timestamps use **Asia/Kolkata**. The UI uses **12-hour AM/PM time**; database timestamps remain timezone-aware.

## Features
- Supabase email/password authentication, sign-up, login, password-reset email and logout.
- Four swipe actions (G IN, G OUT, 3 IN, 3 OUT) with immediate timestamp capture.
- Database-level chronological swipe validation, including protection against duplicate and invalid sequences.
- 9-hour office-span target, 8-hour third-floor target and a 1-hour break allowance; extra third-floor time offsets a shorter break and excess break extends the required span.
- Live session duration, remaining target time and conditional expected-exit estimate.
- Monthly calendar, selected-day history, weekly/monthly/all-date reports.
- Manual missed-swipe entry/edit, confirmed deletion and database audit trigger.
- Excel workbook with daily summary and individual swipe details.
- Responsive dashboard and dark/light preference toggle.

## Setup
1. Create a Supabase project.
2. In Supabase **SQL Editor**, run the entire `supabase/schema.sql` script.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to your Vercel domain and add the local and production redirect URLs.
4. In Supabase **Authentication → Providers → Email**, enable Email. For a personal app, disable public sign-ups after creating your account if you want to prevent other accounts from registering.
5. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` — your Supabase Project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — your Supabase publishable key.
6. Install and run:
   ```bash
   npm install
   npm run dev
   ```
7. Push to GitHub and import the repository into Vercel. Set these two Vercel environment variables for Production (and Preview if desired):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
8. Redeploy after setting environment variables.

The app also accepts the older `NEXT_PUBLIC_SUPABASE_ANON_KEY` variable as a compatibility fallback. Prefer the publishable-key variable for new setup.

## Deploy
Vercel should detect Next.js automatically. Use the default Next.js build command (`next build`) and output settings. Do not configure the project as a static HTML site.

## Attendance rules
- Every valid G IN/G OUT pair contributes to office presence.
- Every valid 3 IN/3 OUT pair contributes to third-floor presence.
- Third-floor time is a subset of the first-G-IN-to-last-G-OUT office span. The 1-hour break allowance is credited against time away from the 3rd floor; third-floor time beyond 8 hours offsets break time.
- 3 IN requires being inside the office; G OUT requires closing an active third-floor session first.
- Multiple sessions per day are supported. Daily sessions are grouped by the India calendar date.
- Recorded office and break totals stop at the final G OUT. While today has an incomplete session and the user is temporarily outside between G OUT and G IN, the expected-exit projection includes the ongoing gap through the current time without changing recorded totals. If both targets were already complete at G OUT, totals and completion status remain frozen. The estimate assumes the user returns and completes remaining work continuously on the 3rd floor.
- Manual time entry accepts `hh:mm AM/PM`, for example `01:30 PM`.

## Tests
Run `npm test` for attendance-engine unit tests. Run `npx tsc --noEmit` and `npm run build` before deployment. GitHub Actions runs these checks on pushes and pull requests.

## Security and privacy
- Supabase Auth protects the dashboard. Row Level Security restricts swipe and audit rows to the authenticated owner.
- A database trigger validates the complete chronological sequence on insert/update and records insert/update/delete audit events.
- The app uses only the public publishable/anon key in the browser; never expose the Supabase service-role key.
- This is a personal tracking utility, not a tamper-proof employer attendance system. Keep your Supabase project and recovery email secure.
