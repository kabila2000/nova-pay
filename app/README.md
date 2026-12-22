# Nova — digital credit card

Sign up, and a card is issued instantly with a **$200 welcome bonus**. Spend it at simulated
merchants, make payments, freeze the card — then optionally connect **Stripe** and **Flutterwave**
to make it real.

> **Honesty first:** out of the box this is a *simulated* card (a locally generated, Luhn-valid
> number — no bank behind it). Connect a Stripe key and cards are issued through Stripe's real
> Issuing API; add Flutterwave keys and you can deposit real money. Issuing real *credit* still
> requires a banking/lending license, so the credit line itself stays simulated.

## Quick start

```bash
npm install
npm run dev
```

Open the URL the `[client]` line prints — usually **http://localhost:5173** (if that port is taken,
Vite uses the next one, e.g. `:5174`).

Production mode:

```bash
npm run build     # builds the React client into client/dist
npm start         # one server, one URL → http://localhost:3001
```

**Test account:** `test@example.com` / `password123` — or sign up for a fresh $200 card.
In a hurry? Hit **💳 Use a demo card** on the signup screen — one click issues a new simulated
card (it skips Stripe even if a key is connected).

## What's in the box

**Card**
- Instant issuance on signup: 16-digit Luhn-valid number, expiry, CVV, your name
- $200 welcome bonus posted as a transaction, celebrated with confetti
- 3D flip, reveal/hide full details (auto-hides after 25s), copy to clipboard
- Freeze/unfreeze — frozen cards really decline purchases

**Money movement**
- Simulated purchases at 8 preset merchants or any custom charge, with real approve/decline logic
  (insufficient credit, frozen card, over-limit)
- Payments to restore available credit; live activity feed
- **Add funds (Flutterwave)** — real deposits via card, mobile money, bank transfer, verified
  server-side with Flutterwave before the card is credited
- **Fraud screening** — purchases are screened with FraudLabs Pro when an API key is configured

**Stripe Issuing** (top-right ⚡ Stripe button)
- Paste an `sk_test_…` key → cards are issued through Stripe's real API (sandbox cards)
- Paste an `sk_live_…` key → same code issues real, spendable Visa cards once Stripe verifies the
  account for Issuing
- Reveal fetches the full PAN on demand (never stored), freeze maps to Stripe's card status,
  purchases run through Stripe's authorization pipeline, and Stripe-side transactions sync into
  the local ledger
- Disconnect returns everyone to demo cards

## Configuration (`.env`)

```ini
FLUTTERWAVE_SECRET_KEY=FLWSECK_TEST-…   # deposits
FLUTTERWAVE_PUBLIC_KEY=FLWPUBK_TEST-…
APP_URL=http://localhost:5173            # Flutterwave redirect target
FRAUDLABSPRO_API_KEY=                    # optional — fraud screening is skipped if empty
PORT=3001
```

Stripe keys are **not** in `.env` — they're entered in the app (stored server-side in the SQLite
`settings` table). Set `STRIPE_SECRET_KEY` in the environment instead if you prefer it there.

For local Stripe testing without a Stripe account, run stripe-mock and start the app with:

```bash
STRIPE_MOCK=1 STRIPE_MOCK_PORT=12111 npm run dev
```

## Architecture

```
server/            Node 26 + Express 5, zero native deps
  db.js            SQLite (node:schema/node:sqlite) + migrations
  auth.js          scrypt password hashing, httpOnly session cookies (30 days)
  api.js           all routes: auth, card, purchases, payments, deposits, settings
  stripe.js        Stripe Issuing integration (issue, reveal, freeze, purchase, sync)
  flutterwave.js   Flutterwave payment init + verification
  fraudlabs.js     FraudLabs Pro order screening
  util.js          Luhn card generation, amount helpers
client/            React 19 + Vite
  src/App.jsx        session bootstrap, toasts, welcome overlay
  src/Dashboard.jsx  main screen
  src/CreditCard.jsx flip / reveal / freeze
  src/StripeModal.jsx, DepositModal.jsx, PaymentModal.jsx, QuickPurchase.jsx, …
data/nova.db       the database (gitignored)
```

**Credit model:** `limit` starts at $200 (the welcome bonus) and *rises with deposits*;
`balance = purchases − payments`; `available = limit − balance`.

### API

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` · `/login` · `/logout` | sessions |
| GET | `/api/me` · `/api/transactions` | account + activity |
| GET | `/api/card/reveal` | full PAN + CVV (on demand, never stored) |
| POST | `/api/card/freeze` | freeze / unfreeze |
| POST | `/api/purchases` · `/api/payments` | spend / repay |
| GET/POST | `/api/deposit/config` · `/intent` · `/confirm` | Flutterwave deposits |
| GET/POST/DELETE | `/api/settings/stripe` | connect, replace, disconnect Stripe |

## License

Demo project — no warranty. Don't use real keys in a public deployment without proper secret
management and a security review.
