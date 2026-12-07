# NeoMBS – Office Attendance Tracker

A mobile-friendly attendance tracker for recording Ground-floor (G) and 3rd-floor swipes.

## Run locally
Open `index.html` in a browser, or run a static server such as:
```bash
npx serve .
```

## Deploy to Vercel
1. Import this GitHub repository into Vercel.
2. Choose **Other** as the framework preset if prompted.
3. Leave build and output settings empty/default for static deployment.
4. Deploy.

## Attendance rules
- Ground-floor office presence target: 9 hours.
- 3rd-floor presence target: 8 hours.
- Break/away-from-3rd-floor time is office presence minus 3rd-floor presence.
- Swipe timestamps are interpreted in Asia/Kolkata.
- Manual missing swipes are marked MANUAL; normal punches are AUTOMATIC.
- Excel export contains daily summaries.

## Important limitations of this first version
- Data is stored in browser localStorage on this device/browser only. Clearing browser data or switching devices can remove or hide records.
- There is no Supabase login, cloud database, cross-device sync, or server-side audit log yet.
- Export Excel regularly as a backup. Do not treat this browser-only version as an official attendance record.
