import { useState } from 'react';
import { usd, randomAmountBetween } from './format.js';

const MERCHANTS = [
  { name: 'Netflix', emoji: '🎬', category: 'Streaming', min: 999, max: 2299 },
  { name: 'Uber', emoji: '🚗', category: 'Transport', min: 850, max: 3200 },
  { name: 'Starbucks', emoji: '☕', category: 'Food & drink', min: 425, max: 1250 },
  { name: 'Amazon', emoji: '📦', category: 'Shopping', min: 1299, max: 5999 },
  { name: 'Spotify', emoji: '🎵', category: 'Streaming', min: 1099, max: 1099 },
  { name: 'DoorDash', emoji: '🛵', category: 'Food & drink', min: 1549, max: 4299 },
  { name: 'Steam', emoji: '🎮', category: 'Gaming', min: 499, max: 3999 },
  { name: 'Apple Store', emoji: '📱', category: 'Technology', min: 99, max: 1999 },
];

export default function QuickPurchase({ card, onPurchase, notify }) {
  const [pending, setPending] = useState(null);
  const [custom, setCustom] = useState({ merchant: '', amount: '' });

  const run = async (key, merchant, amountCents, category) => {
    if (card.frozen) {
      notify('Your card is frozen — unfreeze it to spend.', 'error');
      return false;
    }
    if (amountCents > card.availableCents) {
      notify(`Declined — insufficient credit. ${usd(card.availableCents)} available.`, 'error');
      return false;
    }
    setPending(key);
    try {
      return await onPurchase(merchant, amountCents, category);
    } finally {
      setPending(null);
    }
  };

  const submitCustom = async (e) => {
    e.preventDefault();
    const merchant = custom.merchant.trim();
    const amountCents = Math.round(parseFloat(custom.amount) * 100);
    if (!merchant) return notify('Enter a merchant name.', 'error');
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      return notify('Enter a valid amount, e.g. 12.50', 'error');
    }
    const ok = await run(`custom:${merchant}:${amountCents}`, merchant, amountCents, 'Other');
    if (ok) setCustom({ merchant: '', amount: '' });
  };

  return (
    <section className="panel purchase-panel">
      <div className="panel-head">
        <div>
          <h2>Make a purchase</h2>
          <p className="muted">Each purchase is screened for fraud before approval.</p>
        </div>
      </div>

      <div className="merchant-grid">
        {MERCHANTS.map((m) => {
          const isPending = pending === m.name;
          return (
            <button
              key={m.name}
              type="button"
              className="merchant"
              disabled={pending !== null}
              onClick={() => run(m.name, m.name, randomAmountBetween(m.min, m.max), m.category)}
            >
              <span className="merchant-emoji">{m.emoji}</span>
              <span className="merchant-meta">
                <strong>{m.name}</strong>
                <span>{m.category}</span>
              </span>
              <span className="merchant-amount">{isPending ? 'Screening…' : `from ${usd(m.min)}`}</span>
            </button>
          );
        })}
      </div>

      <form className="custom-form" onSubmit={submitCustom}>
        <input
          className="input"
          type="text"
          placeholder="Merchant name"
          aria-label="Merchant name"
          maxLength={40}
          value={custom.merchant}
          onChange={(e) => setCustom((c) => ({ ...c, merchant: e.target.value }))}
        />
        <input
          className="input"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          placeholder="0.00"
          aria-label="Amount in dollars"
          value={custom.amount}
          onChange={(e) => setCustom((c) => ({ ...c, amount: e.target.value }))}
        />
        <button className="btn btn-ghost" disabled={pending !== null}>
          Charge
        </button>
      </form>
    </section>
  );
}
