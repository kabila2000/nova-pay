/**
 * Stripe Issuing integration.
 *
 * When a Stripe secret key is configured (settings screen or STRIPE_SECRET_KEY
 * env var), cards are issued through Stripe's real Issuing API — a genuine
 * Visa number issued by Stripe's licensed banking partners.
 *
 * - Test keys (sk_test_...): cards work inside Stripe's sandbox only.
 * - Live keys (sk_live_...): cards work on real websites, once Stripe has
 *   verified the account for Issuing.
 *
 * Full card numbers are NEVER stored — they're fetched on demand with
 * expand: ['number', 'cvc'] and returned straight to the signed-in user.
 */
import Stripe from 'stripe';
import db from './db.js';

const KEY_SETTING = 'stripe_secret_key';

let cache = { key: null, client: null };

const mockOptions = () => {
  if (!process.env.STRIPE_MOCK) return {};
  return {
    host: process.env.STRIPE_MOCK_HOST || '127.0.0.1',
    port: Number(process.env.STRIPE_MOCK_PORT) || 12111,
    protocol: 'http',
  };
};

// ---------------------------------------------------------------- key storage

export function getStripeKey() {
  const fromEnv = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (fromEnv) return fromEnv;
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(KEY_SETTING);
  return row?.value || null;
}

export function keySource() {
  return (process.env.STRIPE_SECRET_KEY || '').trim() ? 'env' : 'settings';
}

export function keyMode(key) {
  return key && key.includes('_live_') ? 'live' : 'test';
}

export function maskKey(key) {
  if (!key) return null;
  return `${key.slice(0, 8)}••••${key.slice(-4)}`;
}

export function getStripe() {
  const key = getStripeKey();
  if (!key) return null;
  if (cache.key !== key) {
    cache = { key, client: new Stripe(key, mockOptions()) };
  }
  return cache.client;
}

export function saveKey(key) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(KEY_SETTING, key);
  cache = { key: null, client: null };
}

export function clearKey() {
  db.prepare('DELETE FROM settings WHERE key = ?').run(KEY_SETTING);
  cache = { key: null, client: null };
}

// ---------------------------------------------------------------- errors

export function friendlyStripeError(err) {
  const type = String(err?.type || '');
  const msg = String(err?.message || '');
  const lower = msg.toLowerCase();
  if (type.includes('Authentication')) {
    return 'Stripe rejected that key — it looks invalid or revoked.';
  }
  if (type.includes('Permission') || lower.includes('permission') || lower.includes('not have access')) {
    return "This Stripe account doesn't have Card Issuing enabled yet. Activate it in the Stripe dashboard (Products → Issuing), then try again.";
  }
  if (type.includes('Connection') || lower.includes('network') || lower.includes('fetch failed')) {
    return "Couldn't reach Stripe — check your internet connection.";
  }
  return msg || 'Stripe returned an error.';
}

export function makeClient(key) {
  return new Stripe(key, mockOptions());
}

export async function validateKey(rawKey) {
  const key = String(rawKey || '').trim();
  if (!/^s[kr]_(test|live)_/.test(key)) {
    return {
      ok: false,
      error: "That doesn't look like a Stripe secret key — it should start with sk_test_ or sk_live_.",
    };
  }
  try {
    const client = makeClient(key);
    // Doubles as an Issuing-access check: accounts without Issuing fail here.
    await client.issuing.cardholders.list({ limit: 1 });
    return { ok: true, key };
  } catch (err) {
    return { ok: false, error: friendlyStripeError(err) };
  }
}

// ---------------------------------------------------------------- card issuing

/** Cardholder names: letters and spaces only, max 24 chars (Stripe's rule). */
const sanitizeName = (name) => {
  const clean = String(name || '')
    .normalize('NFKD')
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (clean || 'Cardholder').slice(0, 24);
};

/**
 * Creates a real Stripe cardholder + virtual card.
 * Billing address is a placeholder for test mode; live mode should collect
 * the cardholder's real address (Stripe surfaces missing requirements).
 */
export async function issueStripeCard(user, { frozen = false } = {}) {
  const stripe = getStripe();
  if (!stripe) throw new Error('Stripe is not connected.');

  const cardholder = await stripe.issuing.cardholders.create({
    type: 'individual',
    name: sanitizeName(user.name),
    email: user.email,
    billing: {
      address: {
        line1: '1 Nova Way',
        city: 'San Francisco',
        state: 'CA',
        postal_code: '94105',
        country: 'US',
      },
    },
    metadata: { nova_user_id: String(user.id) },
  });

  const card = await stripe.issuing.cards.create({
    cardholder: cardholder.id,
    currency: 'usd',
    type: 'virtual',
    status: frozen ? 'inactive' : 'active',
    metadata: { nova_user_id: String(user.id) },
  });

  return {
    cardholderId: cardholder.id,
    cardId: card.id,
    last4: card.last4,
    expMonth: String(card.exp_month).padStart(2, '0'),
    expYear: String(card.exp_year),
    requirements: cardholder.requirements?.past_due || [],
  };
}

export async function setFrozenStripe(stripeCardId, frozen) {
  const stripe = getStripe();
  if (!stripe) throw new Error('Stripe is not connected.');
  await stripe.issuing.cards.update(stripeCardId, { status: frozen ? 'inactive' : 'active' });
}

/** Fetches the full PAN + CVC on demand — never persisted. */
export async function revealStripeCard(stripeCardId) {
  const stripe = getStripe();
  if (!stripe) throw new Error('Stripe is not connected.');
  const card = await stripe.issuing.cards.retrieve(stripeCardId, { expand: ['number', 'cvc'] });
  if (!card.number) {
    throw new Error(
      "Stripe didn't return the full card number for this card. Some test-mode cards don't expose it — check the card in your Stripe dashboard or issue a new one."
    );
  }
  return {
    number: card.number,
    cvv: card.cvc || '',
    expMonth: String(card.exp_month).padStart(2, '0'),
    expYear: String(card.exp_year),
    last4: card.last4,
  };
}

export async function cancelStripeCard(stripeCardId) {
  const stripe = getStripe();
  if (!stripe) return;
  try {
    await stripe.issuing.cards.update(stripeCardId, { status: 'canceled' });
  } catch {
    // Card may already be canceled — nothing to do.
  }
}

// ---------------------------------------------------------------- purchases

/**
 * Runs a purchase through Stripe's sandbox authorization pipeline:
 * merchant asks to charge → Stripe approves/declines → capture settles it
 * and creates a real Stripe transaction.
 */
export async function stripePurchase(stripeCardId, { amountCents, merchant }) {
  const stripe = getStripe();
  if (!stripe) throw new Error('Stripe is not connected.');

  const auth = await stripe.testHelpers.issuing.authorizations.create({
    card: stripeCardId,
    amount: amountCents,
    authorization_method: 'online',
    merchant_data: {
      name: merchant,
      city: 'San Francisco',
      country: 'US',
      postal_code: '94105',
      state: 'CA',
    },
  });

  if (!auth.approved) {
    const reason =
      auth.request_history?.[0]?.decline_reason || auth.status || 'declined';
    return { approved: false, reason: `Stripe declined it (${reason}).` };
  }

  let transactionId = null;
  try {
    const captured = await stripe.testHelpers.issuing.authorizations.capture(auth.id);
    const first = captured.transactions?.[0];
    transactionId = typeof first === 'string' ? first : first?.id || null;
  } catch (err) {
    if (!String(err?.message || '').toLowerCase().includes('already')) throw err;
  }

  if (!transactionId) {
    try {
      const list = await stripe.issuing.transactions.list({ card: stripeCardId, limit: 10 });
      transactionId = list.data.find((t) => t.authorization === auth.id)?.id || null;
    } catch {
      // fall through — we still record the purchase with the authorization id
    }
  }

  return { approved: true, authorizationId: auth.id, transactionId };
}

// ---------------------------------------------------------------- sync

const SPEND_TYPES = new Set([
  'capture',
  'force_capture',
  'cash_withdrawal',
  'cash_reimbursement',
  'dispute',
  'network_cost',
]);
const CREDIT_TYPES = new Set(['refund', 'dispute_reversal', 'payment', 'adjustment']);

/** Pulls Stripe's transaction history into the local ledger (deduped). */
export async function syncStripeTransactions(card) {
  const stripe = getStripe();
  if (!stripe || !card.stripe_card_id) return 0;

  const list = await stripe.issuing.transactions.list({
    card: card.stripe_card_id,
    limit: 100,
  });

  const insert = db.prepare(
    `INSERT OR IGNORE INTO transactions
       (card_id, type, merchant, category, amount_cents, created_at, stripe_id)
     VALUES (?,?,?,?,?,?,?)`
  );
  const exists = db.prepare('SELECT 1 FROM transactions WHERE stripe_id IN (?,?)');

  let added = 0;
  for (const t of list.data || []) {
    const isSpend = SPEND_TYPES.has(t.type);
    if (!isSpend && !CREDIT_TYPES.has(t.type)) continue;
    if (exists.get(t.id, t.authorization || '')) continue;

    const amount = (isSpend ? -1 : 1) * Math.abs(t.amount);
    const createdAt = new Date((t.created || Math.floor(Date.now() / 1000)) * 1000).toISOString();
    const info = insert.run(
      card.id,
      isSpend ? 'purchase' : 'payment',
      t.merchant_data?.name || 'Stripe',
      'Stripe',
      amount,
      createdAt,
      t.id
    );
    added += Number(info.changes);
  }
  return added;
}
