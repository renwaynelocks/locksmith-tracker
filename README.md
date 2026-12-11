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
