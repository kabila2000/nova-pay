import { Router } from 'express';
import crypto from 'node:crypto';
import db, { now } from './db.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  setSessionCookie,
  clearSessionCookie,
  getSessionToken,
  requireAuth,
} from './auth.js';
import {
  issueCard,
  normalizeAmount,
  usd,
  generateCardNumber,
  WELCOME_CREDIT_CENTS,
} from './util.js';
import {
  getStripeKey,
  getStripe,
  makeClient,
  keyMode,
  maskKey,
  keySource,
  validateKey,
  saveKey,
  clearKey,
  friendlyStripeError,
  issueStripeCard,
  setFrozenStripe,
  revealStripeCard,
  cancelStripeCard,
  stripePurchase,
  syncStripeTransactions,
} from './stripe.js';
import { initializePayment, verifyTransaction } from './flutterwave.js';
import { screenOrder } from './fraudlabs.js';

const router = Router();

// ---------------------------------------------------------------- helpers

const getCard = (userId) => db.prepare('SELECT * FROM cards WHERE user_id = ?').get(userId);

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, createdAt: user.created_at };
}

function cardSummary(card, user) {
  // The welcome bonus grants the credit line; deposits raise the line itself;
  // balance tracks spend minus payments.
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN type NOT IN ('bonus','deposit') THEN amount_cents ELSE 0 END), 0) AS net
       FROM transactions WHERE card_id = ?`
    )
    .get(card.id);
  const owedCents = Math.max(0, -row.net);
  const key = getStripeKey();
  return {
    id: card.id,
    holder: user.name,
    last4: card.last4 || card.number.slice(-4),
    expMonth: String(card.exp_month).padStart(2, '0'),
    expYear: String(card.exp_year),
    limitCents: card.limit_cents,
    balanceCents: owedCents,
    owedCents,
    availableCents: card.limit_cents - owedCents,
    frozen: card.frozen === 1,
    mode: card.mode || 'demo',
    stripeMode: card.mode === 'stripe' && key ? keyMode(key) : null,
    createdAt: card.created_at,
  };
}

const txToJson = (t) => ({
  id: t.id,
  type: t.type,
  merchant: t.merchant,
  category: t.category,
  amountCents: t.amount_cents,
  createdAt: t.created_at,
  stripeId: t.stripe_id || null,
});

// Best-effort fraud screening — skips silently when the API key isn't set or
// the service is unreachable, so purchases never fail because of the screen.
async function fraudVerdict(req, user, merchant, amountCents) {
  const key = (process.env.FRAUDLABSPRO_API_KEY || '').trim();
  if (!key) return null;
  try {
    const result = await screenOrder({
      key,
      ip: req.ip || '',
      email: user.email,
      amount: (amountCents / 100).toFixed(2),
      currency: 'USD',
      order_id: `nova-${Date.now()}`,
      merchant_domain: 'nova.app',
      merchant,
    });
    if (result?.status === 'REJECT') {
      return 'Declined — this purchase was flagged by the fraud screen.';
    }
    return null;
  } catch {
    return null;
  }
}

function applyStripeCard(cardId, issued) {
  db.prepare(
    `UPDATE cards
        SET mode = 'stripe', stripe_card_id = ?, stripe_cardholder_id = ?,
            last4 = ?, exp_month = ?, exp_year = ?
      WHERE id = ?`
  ).run(
    issued.cardId,
    issued.cardholderId,
    issued.last4,
    Number(issued.expMonth),
    Number(issued.expYear),
    cardId
  );
}

function regenerateDemoCard(cardId) {
  const exp = new Date();
  exp.setFullYear(exp.getFullYear() + 4);
  db.prepare(
    `UPDATE cards
        SET mode = 'demo', stripe_card_id = NULL, stripe_cardholder_id = NULL,
            number = ?, cvv = ?, exp_month = ?, exp_year = ?, last4 = NULL
      WHERE id = ?`
  ).run(
    generateCardNumber(),
    String(Math.floor(100 + Math.random() * 900)),
    exp.getMonth() + 1,
    exp.getFullYear(),
    cardId
  );
}

async function stripeStatusFor(user) {
  const key = getStripeKey();
  const card = getCard(user.id);
  const base = {
    connected: !!key,
    mode: key ? keyMode(key) : null,
    keyMasked: maskKey(key),
    source: keySource(),
    cardMode: card.mode || 'demo',
    requirements: [],
    cardholderStatus: null,
  };
  if (!key || card.mode !== 'stripe' || !card.stripe_cardholder_id) return base;
  try {
    const ch = await getStripe().issuing.cardholders.retrieve(card.stripe_cardholder_id);
    return {
      ...base,
      requirements: ch.requirements?.past_due || [],
      cardholderStatus: ch.status,
    };
  } catch {
    return base;
  }
}

// ---------------------------------------------------------------- auth

router.post('/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body ?? {};

    const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (cleanName.length < 2 || cleanName.length > 60) {
      return res.status(400).json({ error: 'Please enter your name (2–60 characters).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(cleanEmail)) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists. Try logging in instead.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const info = db
      .prepare(
        'INSERT INTO users (name, email, password_hash, password_salt, created_at) VALUES (?,?,?,?,?)'
      )
      .run(cleanName, cleanEmail, hashPassword(password, salt), salt, now());

    const userId = Number(info.lastInsertRowid);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    let card = issueCard(userId);

    // If Stripe is connected, issue the card through Stripe's real API.
    let warning = null;
    if (getStripeKey()) {
      try {
        applyStripeCard(card.id, await issueStripeCard(user));
        card = getCard(userId);
      } catch (err) {
        warning = `Stripe couldn't issue the card (${friendlyStripeError(err)}) — a demo card was issued instead.`;
      }
    }

    setSessionCookie(res, createSession(userId));
    res.status(201).json({
      user: publicUser(user),
      card: cardSummary(card, user),
      ...(warning ? { warning } : {}),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong creating your account.' });
  }
});

router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
    if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    setSessionCookie(res, createSession(user.id));
    res.json({ user: publicUser(user), card: cardSummary(getCard(user.id), user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong logging in.' });
  }
});

// Instant demo account — issues a simulated card even when Stripe is connected.
router.post('/auth/demo', (req, res) => {
  try {
    const slug = crypto.randomBytes(5).toString('hex');
    const name = `Demo User`;
    const email = `demo-${slug}@nova.demo`;
    const password = crypto.randomBytes(18).toString('base64url');

    const salt = crypto.randomBytes(16).toString('hex');
    const info = db
      .prepare(
        'INSERT INTO users (name, email, password_hash, password_salt, created_at) VALUES (?,?,?,?,?)'
      )
      .run(name, email, hashPassword(password, salt), salt, now());

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
    const card = issueCard(user.id); // always the simulated card — no Stripe

    setSessionCookie(res, createSession(user.id));
    res.status(201).json({ user: publicUser(user), card: cardSummary(card, user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create a demo account.' });
  }
});

router.post('/auth/logout', (req, res) => {
  const token = getSessionToken(req);
  if (token) destroySession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- account

router.get('/me', requireAuth, (req, res) => {
  const card = getCard(req.user.id);
  if (!card) return res.status(404).json({ error: 'No card found for this account.' });
  res.json({ user: publicUser(req.user), card: cardSummary(card, req.user) });
});

router.get('/transactions', requireAuth, async (req, res) => {
  try {
    const card = getCard(req.user.id);
    if (card.mode === 'stripe') {
      // Pull any Stripe-side transactions we haven't seen (best effort).
      try {
        await syncStripeTransactions(card);
      } catch {
        // offline or Stripe hiccup — serve what we have locally
      }
    }
    const rows = db
      .prepare(
        `SELECT id, type, merchant, category, amount_cents, created_at, stripe_id
         FROM transactions WHERE card_id = ? ORDER BY id DESC LIMIT 100`
      )
      .all(card.id);
    res.json({ transactions: rows.map(txToJson) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load transactions.' });
  }
});

// ---------------------------------------------------------------- card

router.get('/card/reveal', requireAuth, async (req, res) => {
  try {
    const card = getCard(req.user.id);
    if (card.mode === 'stripe') {
      const d = await revealStripeCard(card.stripe_card_id);
      return res.json({
        number: d.number,
        cvv: d.cvv,
        expMonth: d.expMonth,
        expYear: d.expYear,
        holder: req.user.name,
      });
    }
    res.json({
      number: card.number,
      cvv: card.cvv,
      expMonth: String(card.exp_month).padStart(2, '0'),
      expYear: String(card.exp_year),
      holder: req.user.name,
    });
  } catch (err) {
    res.status(502).json({ error: friendlyStripeError(err) });
  }
});

router.post('/card/freeze', requireAuth, async (req, res) => {
  try {
    const frozen = req.body?.frozen;
    if (typeof frozen !== 'boolean') {
      return res.status(400).json({ error: 'Expected { frozen: true|false }.' });
    }
    const card = getCard(req.user.id);

    if (card.mode === 'stripe') {
      // Real freeze: Stripe declines authorizations on inactive cards.
      try {
        await setFrozenStripe(card.stripe_card_id, frozen);
      } catch (err) {
        return res.status(502).json({ error: friendlyStripeError(err) });
      }
    }

    db.prepare('UPDATE cards SET frozen = ? WHERE id = ?').run(frozen ? 1 : 0, card.id);
    res.json({ card: cardSummary(getCard(req.user.id), req.user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update the card.' });
  }
});

// ---------------------------------------------------------------- money movement

router.post('/purchases', requireAuth, async (req, res) => {
  try {
    const card = getCard(req.user.id);
    const summary = cardSummary(card, req.user);
    const { merchant, amountCents, category } = req.body ?? {};

    const cleanMerchant = typeof merchant === 'string' ? merchant.trim().slice(0, 40) : '';
    const amount = normalizeAmount(amountCents);

    if (!cleanMerchant) return res.status(400).json({ error: 'Merchant name is required.' });
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Enter an amount greater than $0.00.' });
    }
    if (amount > summary.limitCents) {
      return res
        .status(400)
        .json({ error: `Amount can't exceed your credit limit of ${usd(summary.limitCents)}.` });
    }
    if (card.frozen) {
      return res.status(402).json({ error: 'Declined — your card is frozen. Unfreeze it to spend.' });
    }
    if (amount > summary.availableCents) {
      return res.status(402).json({
        error: `Declined — insufficient credit. ${usd(summary.availableCents)} available.`,
      });
    }

    const cleanCategory =
      typeof category === 'string' && category.trim() ? category.trim().slice(0, 30) : 'Shopping';

    // Screen the purchase for fraud before authorizing it.
    const verdict = await fraudVerdict(req, req.user, cleanMerchant, amount);
    if (verdict) return res.status(402).json({ error: verdict });

    // Stripe mode: run a real sandbox authorization + capture first.
    let stripeRef = null;
    if (card.mode === 'stripe') {
      const result = await stripePurchase(card.stripe_card_id, {
        amountCents: amount,
        merchant: cleanMerchant,
      });
      if (!result.approved) {
        return res.status(402).json({ error: `Declined — ${result.reason}` });
      }
      stripeRef = result.transactionId || result.authorizationId;
    }

    const info = db
      .prepare(
        `INSERT INTO transactions (card_id, type, merchant, category, amount_cents, created_at, stripe_id)
         VALUES (?,?,?,?,?,?,?)`
      )
      .run(card.id, 'purchase', cleanMerchant, cleanCategory, -amount, now(), stripeRef);

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(Number(info.lastInsertRowid));
    res
      .status(201)
      .json({ card: cardSummary(getCard(req.user.id), req.user), transaction: txToJson(tx) });
  } catch (err) {
    if (err?.type && err?.message) return res.status(502).json({ error: friendlyStripeError(err) });
    console.error(err);
    res.status(500).json({ error: 'Could not complete the purchase.' });
  }
});

router.post('/payments', requireAuth, (req, res) => {
  try {
    const card = getCard(req.user.id);
    const summary = cardSummary(card, req.user);
    const amount = normalizeAmount(req.body?.amountCents);

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Enter an amount greater than $0.00.' });
    }
    if (summary.owedCents === 0) {
      return res.status(400).json({ error: 'Your balance is $0.00 — nothing to pay right now.' });
    }
    if (amount > summary.owedCents) {
      return res
        .status(400)
        .json({ error: `Payment can't exceed your balance of ${usd(summary.owedCents)}.` });
    }

    const info = db
      .prepare(
        `INSERT INTO transactions (card_id, type, merchant, category, amount_cents, created_at)
         VALUES (?,?,?,?,?,?)`
      )
      .run(card.id, 'payment', 'Payment', 'Payment', amount, now());

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(Number(info.lastInsertRowid));
    res
      .status(201)
      .json({ card: cardSummary(getCard(req.user.id), req.user), transaction: txToJson(tx) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not record the payment.' });
  }
});

// ---------------------------------------------------------------- deposits (Flutterwave)

const DEPOSIT_MIN_CENTS = 100;
const DEPOSIT_MAX_CENTS = 1_000_000; // $10,000

router.get('/deposit/config', requireAuth, (req, res) => {
  const configured = Boolean(
    (process.env.FLUTTERWAVE_SECRET_KEY || '').trim() &&
      (process.env.FLUTTERWAVE_PUBLIC_KEY || '').trim()
  );
  if (!configured) {
    return res.status(503).json({ error: 'Flutterwave is not configured on the server.' });
  }
  res.json({ publicKey: process.env.FLUTTERWAVE_PUBLIC_KEY.trim(), currency: 'USD' });
});

router.post('/deposit/intent', requireAuth, async (req, res) => {
  try {
    if (
      !(
        (process.env.FLUTTERWAVE_SECRET_KEY || '').trim() &&
        (process.env.FLUTTERWAVE_PUBLIC_KEY || '').trim()
      )
    ) {
      return res.status(503).json({ error: 'Flutterwave is not configured on the server.' });
    }

    const amount = normalizeAmount(req.body?.amountCents);
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Enter an amount greater than $0.00.' });
    }
    if (amount < DEPOSIT_MIN_CENTS) {
      return res.status(400).json({ error: 'Minimum deposit is $1.00.' });
    }
    if (amount > DEPOSIT_MAX_CENTS) {
      return res.status(400).json({ error: 'Maximum deposit is $10,000.00.' });
    }

    const txRef = `nova-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      'INSERT INTO deposits (user_id, tx_ref, amount_cents, status, created_at) VALUES (?,?,?,?,?)'
    ).run(req.user.id, txRef, amount, 'pending', now());

    const redirectUrl = `${(process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '')}/deposit/callback`;
    const payment = await initializePayment({
      amount: amount / 100,
      currency: 'USD',
      email: req.user.email,
      fullName: req.user.name,
      txRef,
      redirectUrl,
    });

    res.status(201).json({ txRef, amount: amount / 100, link: payment?.link || null });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: err.message || 'Could not start the deposit.' });
  }
});

router.post('/deposit/confirm', requireAuth, async (req, res) => {
  try {
    const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef.trim() : '';
    const deposit = txRef
      ? db.prepare('SELECT * FROM deposits WHERE tx_ref = ? AND user_id = ?').get(txRef, req.user.id)
      : null;
    if (!deposit) return res.status(404).json({ error: 'Deposit not found.' });

    // Already credited (double-click / repeated confirm) — just return the card.
    if (deposit.status === 'completed') {
      return res.json({ card: cardSummary(getCard(req.user.id), req.user), alreadyCompleted: true });
    }

    let verified;
    try {
      verified = await verifyTransaction(deposit.tx_ref);
    } catch (err) {
      return res.status(502).json({ error: err.message || 'Could not verify the payment.' });
    }

    if (verified?.status !== 'successful') {
      return res.status(402).json({ error: 'Deposit was not completed — no payment was captured.' });
    }

    // Credit what Flutterwave says was actually paid (protects against drift).
    const paidCents = Math.round(Number(verified.amount) * 100);
    const credited = Number.isFinite(paidCents) && paidCents >= DEPOSIT_MIN_CENTS
      ? paidCents
      : deposit.amount_cents;

    // Deposits raise the credit line itself; the transaction type is excluded
    // from the balance math (see cardSummary).
    const card = getCard(req.user.id);
    db.prepare('UPDATE cards SET limit_cents = limit_cents + ? WHERE id = ?').run(credited, card.id);
    db.prepare(
      `INSERT INTO transactions (card_id, type, merchant, category, amount_cents, created_at)
       VALUES (?,?,?,?,?,?)`
    ).run(card.id, 'deposit', 'Flutterwave deposit', 'Deposit', credited, now());
    db.prepare("UPDATE deposits SET status = 'completed' WHERE id = ?").run(deposit.id);

    res.json({ card: cardSummary(getCard(req.user.id), req.user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not confirm the deposit.' });
  }
});

// ---------------------------------------------------------------- Stripe settings

router.get('/settings/stripe', requireAuth, async (req, res) => {
  try {
    res.json(await stripeStatusFor(req.user));
  } catch (err) {
    res.status(500).json({ error: friendlyStripeError(err) });
  }
});

router.post('/settings/stripe', requireAuth, async (req, res) => {
  try {
    const v = await validateKey(req.body?.secretKey);
    if (!v.ok) return res.status(400).json({ error: v.error });

    const oldKey = getStripeKey();
    const card = getCard(req.user.id);
    const keyChanged = v.key !== oldKey;

    saveKey(v.key);

    let warning = null;
    let upgraded = false;

    if (card.mode !== 'stripe') {
      // First connect (or reconnect after disconnect): issue this user's card via Stripe.
      try {
        applyStripeCard(card.id, await issueStripeCard(req.user, { frozen: card.frozen === 1 }));
        upgraded = true;
      } catch (err) {
        warning = `Key saved, but card issuing failed: ${friendlyStripeError(err)}`;
      }
    } else if (keyChanged && oldKey) {
      // Different account: re-issue first, then cancel the old card.
      try {
        const issued = await issueStripeCard(req.user, { frozen: card.frozen === 1 });
        applyStripeCard(card.id, issued);
        upgraded = true;
        try {
          await makeClient(oldKey).issuing.cards.update(card.stripe_card_id, { status: 'canceled' });
        } catch {
          // old card may already be gone — not fatal
        }
      } catch (err) {
        warning = `New key saved, but your card stayed on the previous Stripe account (${friendlyStripeError(err)}).`;
      }
    }

    res.json({ ...(await stripeStatusFor(req.user)), upgraded, warning });
  } catch (err) {
    res.status(500).json({ error: friendlyStripeError(err) });
  }
});

router.delete('/settings/stripe', requireAuth, async (req, res) => {
  try {
    const key = getStripeKey();
    if (!key) return res.status(400).json({ error: 'No Stripe key is configured.' });
    if (keySource() === 'env') {
      return res.status(400).json({
        error: 'This key comes from the STRIPE_SECRET_KEY environment variable — remove it there and restart the server.',
      });
    }

    // Cancel every card issued under this key and return those users to demo cards.
    const stripeCards = db.prepare("SELECT * FROM cards WHERE mode = 'stripe'").all();
    for (const c of stripeCards) {
      try {
        await cancelStripeCard(c.stripe_card_id);
      } catch {
        // best effort
      }
      regenerateDemoCard(c.id);
    }

    clearKey();
    res.json({
      ...(await stripeStatusFor(req.user)),
      card: cardSummary(getCard(req.user.id), req.user),
    });
  } catch (err) {
    res.status(500).json({ error: friendlyStripeError(err) });
  }
});

export { cardSummary, WELCOME_CREDIT_CENTS };
export default router;
