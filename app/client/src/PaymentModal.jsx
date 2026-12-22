import { useEffect, useState } from 'react';
import { usd } from './format.js';

export default function PaymentModal({ open, card, onClose, onSubmit }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setAmount((card.owedCents / 100).toFixed(2));
      setError('');
      setBusy(false);
    }
  }, [open, card.owedCents]);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const cents = Math.round(parseFloat(amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      setError('Enter an amount greater than $0.00.');
      return;
    }
    if (cents > card.owedCents) {
      setError(`Payment can't exceed your balance of ${usd(card.owedCents)}.`);
      return;
    }
    setBusy(true);
    const ok = await onSubmit(cents);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Make a payment">
        <div className="modal-head">
          <h2>Make a payment</h2>
          <button className="toast-close" onClick={onClose} aria-label="Close" disabled={busy}>
            ×
          </button>
        </div>

        <p className="muted">
          Current balance <strong className="good">{usd(card.owedCents)}</strong> · available credit{' '}
          {usd(card.availableCents)}
        </p>

        <form onSubmit={submit}>
          <div className="amount-wrap">
            <span>$</span>
            <input
              className="input amount-input"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label="Payment amount"
            />
          </div>

          <div className="chips">
            <button
              type="button"
              className="chip-btn"
              onClick={() => setAmount((card.owedCents / 100).toFixed(2))}
            >
              Full balance · {usd(card.owedCents)}
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() =>
                setAmount((Math.min(card.owedCents, Math.round(card.limitCents / 2)) / 100).toFixed(2))
              }
            >
              Half limit
            </button>
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Processing…' : `Pay ${usd(Math.round((parseFloat(amount) || 0) * 100))}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
