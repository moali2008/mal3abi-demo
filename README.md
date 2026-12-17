# ملعبي — Mal3abi (demo 2.0)

A mobile-first Arabic (RTL) demo app for football pitch owners in Karbala, Iraq, with two
interfaces on one phone: the pitch owner and the player/captain. The switch at the top
(«الملعب» / «اللاعب») flips between them, and both sides share the same local data, so a
request sent from the player side shows up straight away on the owner side.

No debts: every team pays the full price before it plays, so a booking that has started
counts as paid and there are no deposits or balances to chase.

**Live demo:** https://moali2008.github.io/mal3abi-demo/

## Owner side

- **«الليلة»**: tonight at the counter. Income, occupancy, games playing now with a
  countdown, and one card per booking with the one to three taps needed right now:
  «✓ أكدوا», WhatsApp, «💵 استلمت», «🚫 ما إجه».
- **Confirm or release**: a team confirms at least 2 hours before it plays. Once that deadline
  passes, the card offers «حرّر الوقت», and teams on the waitlist for that time are shown at once.
- **Requests from players**: accept (the booking is made and a confirmation message is ready)
  or decline (an apology with the free hours that day, and the waitlist if the time is taken).
- **Tools**: free-hours message for WhatsApp groups (with an optional offer price), the day's
  summary, the waitlist, and a one-tap backup file with restore.
- Schedule per pitch, customers with their history and no-shows, weekly and monthly accounts.
- **The cup**: a league table, fixtures and results; scores with goal steppers, penalties in
  the final and a player of the match; a new cup built from customers in one form (each game
  takes the planned hour, or the nearest free hour that evening, and any game without a time
  gets «حدد موعد المباراة»); a 1080×1350 result picture to share as a story.

## Player side

- **«احجز»**: the free hours for the next 7 days per pitch; one tap sends a booking request.
- **«مبارياتي»**: the next game with a countdown, «أكّد حضورنا للملعب», the squad list (coming /
  maybe / not coming, who paid their share), a random split into two sides, and reminders.
- **«البطولة»**: the table with the player's team highlighted, results and result pictures.
- **«نحتاج لاعب»**: posts for a missing player or an opponent, answered on WhatsApp.

## How it works

- Static site in plain HTML, CSS and JavaScript (`data.js`, `app.js`, `tools.js`, `tour.js`,
  `player.js`): no backend, no login, no payments.
- All data is sample data generated relative to today and kept in the browser's
  `localStorage` (key `mal3abi:v1`, store version 3). Settings → «إعادة ضبط البيانات التجريبية»
  restores it.
- Sample teams and phone numbers are made up. For sample teams, the WhatsApp button opens
  WhatsApp's chat picker with the message ready, so nobody real is messaged by accident.
- Script and style links carry `?v=` so a new release is never served from an old cache;
  raise it, and the cache name in `sw.js`, with each release.

Run locally: `python -m http.server` in this folder, then open http://localhost:8000
