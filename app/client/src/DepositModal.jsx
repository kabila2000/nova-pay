import { useState } from 'react';
import { usd } from './format.js';

export default function DepositModal({
  open,
  onClose,
  amount,
  setAmount,
  busy,
  error,
  flutterwaveReady,
  depositComplete,
  onSubmit,
  onComplete,
}) {
  if (!open) return null;

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy && !depositComplete) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Add funds">
        <div className="modal-head">
          <h2>Add funds to your card</h2>
          <button
            className="toast-close"
            onClick={onClose}
            aria-label="Close"
            disabled={busy || depositComplete}
          >
            ×
          </button>
        </div>

        {depositComplete ? (
          <div className="stripe-success">
            <span className="success-icon">✓</span>
            <h3>Funds added</h3>
            <p className="muted">Your card has been credited. You can now spend it.</p>
            <button className="btn btn-primary" onClick={onComplete} disabled={busy}>
              Done
            </button>
          </div>
        ) : (
          <>
            <p className="muted">
              Deposit real money to your Nova card using Flutterwave (card, mobile money, bank
              transfer).
            </p>

            {!flutterwaveReady && (
              <div className="form-error" role="alert">
                Flutterwave is not configured on the server.
              </div>
            )}

            <div className="amount-wrap">
              <span>$</span>
              <input
                className="input amount-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="0.01"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-label="Deposit amount"
                disabled={!flutterwaveReady}
              />
            </div>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
                disabled={busy || depositComplete}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onSubmit}
                disabled={busy || !flutterwaveReady || depositComplete}
              >
                {busy ? 'Processing…' : `Add ${usd(Math.round((parseFloat(amount) || 0) * 100))}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
