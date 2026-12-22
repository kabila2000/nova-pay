import db, { now } from './db.js';

/** The signup bonus: $200 of welcome credit, applied when the card is issued. */
export const WELCOME_CREDIT_CENTS = 20_000;

/**
 * Luhn check digit for a 15-digit partial PAN.
 * In the finished 16-digit number, digits at even indexes get doubled.
 */
function luhnCheckDigit(partial) {
  let sum = 0;
  for (let i = 0; i < partial.length; i++) {
    let d = Number(partial[i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

/** Generates a Luhn-valid 16-digit test card number (simulated — not a real PAN). */
export function generateCardNumber() {
  const bin = '4108';
  let partial = bin;
  while (partial.length < 15) partial += String(Math.floor(Math.random() * 10));
  return partial + String(luhnCheckDigit(partial));
}

/** Issues a fresh card for a user and posts the $200 welcome bonus. */
export function issueCard(userId) {
  const exp = new Date();
  exp.setFullYear(exp.getFullYear() + 4);

  const number = generateCardNumber();
  const cvv = String(Math.floor(100 + Math.random() * 900));

  const info = db
    .prepare(
      `INSERT INTO cards (user_id, number, cvv, exp_month, exp_year, frozen, limit_cents, created_at)
       VALUES (?,?,?,?,?,0,?,?)`
    )
    .run(userId, number, cvv, exp.getMonth() + 1, exp.getFullYear(), WELCOME_CREDIT_CENTS, now());

  const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(Number(info.lastInsertRowid));

  db.prepare(
    `INSERT INTO transactions (card_id, type, merchant, category, amount_cents, created_at)
     VALUES (?,?,?,?,?,?)`
  ).run(card.id, 'bonus', 'Welcome bonus', 'Bonus', WELCOME_CREDIT_CENTS, now());

  return card;
}

/** Accepts an amount as integer cents (number) or a dollar string like "12.34". */
export function normalizeAmount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'string' && /^\d{1,7}(\.\d{1,2})?$/.test(value.trim())) {
    return Math.round(parseFloat(value) * 100);
  }
  return null;
}

export const usd = (cents) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
