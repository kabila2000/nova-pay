/** The signup bonus credited to every new card. */
export const WELCOME_BONUS_CENTS = 20_000;

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export const usd = (cents) => money.format((cents ?? 0) / 100);

export const shortDate = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export const timeOf = (iso) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export const firstName = (name) => (name || '').trim().split(/\s+/)[0] || 'there';

export const randomAmountBetween = (minCents, maxCents) =>
  Math.floor(minCents + Math.random() * (maxCents - minCents + 1));
