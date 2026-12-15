# Locksmith Tracker

A fast, mobile-first finance tracker for a 1099 mobile locksmith. Install it on iPhone and iPad from Safari ("Add to Home Screen"). It syncs between devices through Supabase and works offline.

**Setting it up?** Read [SETUP.md](SETUP.md).

## What's inside
- `index.html`, `app.css`, `js/`: the app (plain HTML, CSS and JavaScript, no build step)
- `config.js`: your Supabase project URL and publishable key
- `sw.js`, `manifest.webmanifest`, `icons/`: install-to-home-screen and offline support
- `supabase-setup.sql`: one-time database setup
- `tests/`: automated tests (run by Claude, not needed on your devices)

## Job math
- Remaining = total − parts. My cut = remaining × 40% (car key) or 35% (non-car-key).
- Parts are always reimbursed in full.
- Card money is collected by the company; cash (cash, check, Cash App, Zelle, Venmo) is held by me.
- Per job: company owes me = my cut + parts − cash I'm holding.
- Weekly settlement = sum of that across the week (Mon–Sun) + anything unsettled from earlier weeks.
- Net profit = my cuts − expenses. Parts don't count; bills and one-off payments are tracked separately.

## New in version 1.2
- **Add jobs from Office Chat:** at the bottom of Home (and Calendar), tap **Add photo** to pick ticket screenshots, or paste a ticket and tap **Read pasted text**. Check what was read, then add to the calendar. Text is read on the device; nothing is sent anywhere. The reader downloads once (about 7 MB), then works offline.
- **Calendar tab:** each day's jobs with Call (dials the extension too), Directions (Apple Maps) and Complete (opens Log Job already filled in). Appointment reminders update the time instead of adding a second copy. Jobs can be marked cancelled.
- **Expense Boxes** (Home → Expenses): spending by box for a week, month or year, split into Card and Cash, with blue (good) / red (bad) marks and what bad spending costs your savings goal.
- **Log Expense** now has Where, Card/Cash and Good/Bad. The box is picked from the store name and learns from your choices.
