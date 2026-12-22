import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function StripeModal({ open, onClose, notify, onCardChange }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [secretKey, setSecretKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setStatus(await api('/api/settings/stripe'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setSecretKey('');
      setError('');
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const refreshCard = async () => {
    try {
      const me = await api('/api/me');
      onCardChange?.(me.card);
    } catch {
      // the page still works — the card refreshes on next reload
    }
  };

  const connect = async (e) => {
    e.preventDefault();
    if (!secretKey.trim()) return setError('Paste your Stripe secret key first.');
    setBusy(true);
    setError('');
    try {
      const res = await api('/api/settings/stripe', {
        method: 'POST',
        body: { secretKey: secretKey.trim() },
      });
      setStatus(res);
      setSecretKey('');
      await refreshCard();
      notify(
        res.upgraded
          ? 'Stripe connected — your card was re-issued through Stripe.'
          : 'Stripe key saved.',
        'success'
      );
      if (res.warning) notify(res.warning, 'error');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api('/api/settings/stripe', { method: 'DELETE' });
      setStatus(res);
      if (res.card) onCardChange?.(res.card);
      notify('Stripe disconnected — you are back on a demo card.', 'info');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const connected = Boolean(status?.connected);
  const mode = status?.mode;

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Stripe card issuing">
        <div className="modal-head">
          <h2>Stripe card issuing</h2>
          <button className="toast-close" onClick={onClose} aria-label="Close" disabled={busy}>
            ×
          </button>
        </div>

        <p className="muted">
          Connect a Stripe secret key and every card is issued through Stripe's real Issuing API —
          a genuine Visa number from Stripe's licensed banking partners.
        </p>

        {loading ? (
          <p className="muted">Checking connection…</p>
        ) : (
          <>
            {connected && (
              <div className="stripe-status">
                <div className="stripe-status-row">
                  <span className={`status-chip ${mode === 'live' ? 'chip-active' : 'chip-stripe'}`}>
                    ● Connected · {mode === 'live' ? 'live mode' : 'test mode'}
                  </span>
                  <span className="muted mono">{status.keyMasked}</span>
                </div>

                <p className="muted">
                  {status.cardMode === 'stripe'
                    ? 'Your card is issued through Stripe.'
                    : 'No Stripe card yet — connect a key to issue one.'}
                </p>

                {status.requirements?.length > 0 && (
                  <div className="form-error" role="alert">
                    Stripe needs more from this account before it can issue live cards:{' '}
                    {status.requirements.join(', ')}.
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={connect} className="stripe-form">
              <input
                className="input"
                type="password"
                placeholder={connected ? 'Paste a new key to replace it' : 'sk_test_…'}
                aria-label="Stripe secret key"
                autoComplete="off"
                spellCheck="false"
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
                disabled={busy}
              />
              <div className="modal-actions">
                {connected && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={disconnect}
                    disabled={busy}
                    title="Disconnect Stripe and go back to a simulated card"
                  >
                    Use demo card
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Working…' : connected ? 'Replace key' : 'Connect Stripe'}
                </button>
              </div>
            </form>

            <p className="stripe-note muted">
              Test keys (<span className="mono">sk_test_…</span>) work in Stripe's sandbox. Live keys
              (<span className="mono">sk_live_…</span>) issue cards that spend on real websites once
              Stripe verifies your account for Issuing. The key is stored server-side and never sent
              to the browser.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
