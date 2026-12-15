# Architecture

- `js/logic.js`: single source of truth for all rules (book, cancel, complete, rate, createOffer, audit, seed). Pure functions on a state object; no DOM access.
- `js/app.js`: renders the UI, handles events, persists state to `localStorage` under key `skillswap.v1`.
- `js/config.js`: roll number shown on the landing page.
- State shape: `{ members, offers[{slots[]}], bookings, ledger, seq }`. Balances are derived: `10 + sum(ledger)`.
- No backend, no database, no secrets.
