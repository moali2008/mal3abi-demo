# ملعبي — Mal3abi (demo)

A mobile-first Arabic (RTL) demo app for football pitch owners in Karbala, Iraq:
bookings without double-booking, a day schedule per pitch, teams, weekly/monthly income
and expenses, and ready-made WhatsApp reminders.

No debts: every team pays the full price before it plays, so a booking that has started
counts as paid and there are no deposits or balances to chase.

**Live demo:** https://moali2008.github.io/mal3abi-demo/

- Static site in plain HTML, CSS and JavaScript: no backend, no login, no payments.
- All data is sample data generated relative to today and kept in the browser's
  `localStorage` (key `mal3abi:v1`). Settings → «إعادة ضبط البيانات التجريبية» restores it.
- Sample teams and phone numbers are made up. For sample teams, the WhatsApp button opens
  WhatsApp's chat picker with the message ready, so nobody real is messaged by accident.

Run locally: `python -m http.server` in this folder, then open http://localhost:8000
