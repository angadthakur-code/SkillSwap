# SkillSwap: Peer Skill Exchange & Time-Credit Platform

Students teach what they know and learn what they need, paying each other in **time credits**.
Static web app (HTML, CSS, vanilla JS). Data is stored in the browser's `localStorage`, so no backend, database, API keys or `.env` file is needed.

## Roll number
The roll number is set in `js/config.js` (currently `2601030044`) and shown on the landing page. Change it there if needed.

## Run locally
- Easiest: double-click `index.html`.
- Or: `npx serve .` (or `python3 -m http.server 8000`) and open the printed address.
- Rule tests (Node 16+, no installs): `npm test` (14 tests)
- Full browser test (optional): `pip install playwright && playwright install chromium && python3 tests/e2e.py` (39 checks through the real UI)

## Deploy (public link, no sign-in)
- **Netlify**: drag the project folder onto https://app.netlify.com/drop.
- **Vercel**: push to GitHub, then Import Project in Vercel. Framework preset: *Other*, no build command, output directory = root.
- **GitHub Pages**: push to GitHub, Settings > Pages > Deploy from branch `main`, folder `/ (root)`.
Then open the link in an incognito window and run the self-test scenarios.

## Features (all 5 required modules)
| Module | What it does |
|---|---|
| Marketplace | 14 offers; search by title/mentor; category + level filters; sort by cost or rating (all combine); "Fully Booked" offers can't be booked; can't book your own offer |
| Credit Wallet | 10 starting credits; balance is **computed** as 10 + sum(ledger), so it can never drift; ledger of booking / refund / earning entries; CSV export |
| Session Booking | Blocks: not enough credits, slot taken, slot in the past, 3 active bookings, overlapping time, own offer. Unique booking ID (`BK-XXXXXX`); credits deducted immediately |
| My Sessions | Booked, Completed, Cancelled; cancel = full refund if 2h or more before start, otherwise 50% rounded down; slot reopens; one rating (1 to 5) per completed session, average updates |
| Mentor Desk | Create offers (validated, at least one future slot); see bookings sorted by start time; mark Completed only after start; mentor is paid on completion only; Cancelled can't be completed |
Extras: reset-demo button, CSV ledger export, credit-integrity audit shown on the Wallet page, persisted selected member.

## Where the logic lives
`js/logic.js` holds **every** rule (book, cancel, complete, rate, createOffer). `js/app.js` only draws the UI and calls it. This is the single source of truth, which keeps wallet and ledger consistent.

## Design decisions to explain in your viva
- **Balance is derived, never stored**: `balance = 10 + sum(ledger)`. No reconciliation bugs are possible.
- **Credits held while Booked**: the learner is charged at booking; the mentor is only paid at completion.
- **Late-cancel remainder**: the non-refunded 50% is recorded on the booking as *forfeited*, not given to the mentor (the spec says mentors earn only on completion). The audit line on the Wallet page shows `wallets + held for booked sessions + forfeited = credits issued`.
- **Active booking** = status Booked (including a session whose start time has passed but isn't yet completed).
- **Overlap** uses start/end times: two sessions clash if `startA < endB && endA > startB` (back-to-back is allowed).
- **Real time**: all past/future/2-hour checks use `Date.now()`.
- Cancelling after a session has already started is allowed and counts as "less than 2 hours" (50%).

## Testing the time-based rules live
Seed slots are generated relative to the moment data is first created (or reset):
- ~3 minutes ahead (Python for beginners, Guitar chords): book it, wait until it starts, then switch to the mentor and mark it Completed.
- ~1.5 hours ahead (Spanish, Poster design): book, then cancel for the **50% refund**.
- 3+ hours ahead: cancel for a **full refund**.
Use **Reset demo data** (footer) to regenerate fresh slots.

## Self-test table
Covered by automated tests in `tests/logic.test.js` (14 passing) and by manual UI checks: booking, each of the 5 blocks, full/50% refund, slot reopening, completion rules, one rating, offer validation, persistence after refresh.

## Structure
```
SkillSwap/
├── index.html
├── css/styles.css
├── js/config.js   (roll number)
├── js/logic.js    (rules engine)
├── js/app.js      (UI)
├── tests/logic.test.js  (rules) and tests/e2e.py (browser)
├── package.json  .gitignore  README.md
```

## Known limitations
- Data is per browser (localStorage), not shared between devices; clearing site data resets it.
- Google Fonts is loaded from the web; the app falls back to system fonts offline.
- Demo members are fictional; there is no real authentication (by design of the problem statement).
