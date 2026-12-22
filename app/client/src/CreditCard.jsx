import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const REVEAL_MS = 25_000;

const formatPan = (number) => number.replace(/(\d{4})(?=\d)/g, '$1 ').trim();

export default function CreditCard({ card, mock = false, notify }) {
  const [flipped, setFlipped] = useState(false);
  const [details, setDetails] = useState(null);
  const [busy, setBusy] = useState(false);
  const timerRef = useRef(null);

  const hideDetails = () => {
    clearTimeout(timerRef.current);
    setDetails(null);
  };

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const toggleReveal = async () => {
    if (details) {
      hideDetails();
      return;
    }
    setBusy(true);
    try {
      const d = await api('/api/card/reveal');
      setDetails(d);
      notify?.('Card details visible for 25 seconds', 'info');
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(hideDetails, REVEAL_MS);
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyNumber = async () => {
    if (!details) return;
    try {
      await navigator.clipboard.writeText(details.number);
      notify?.('Card number copied', 'success');
    } catch {
      notify?.("Couldn't copy to the clipboard", 'error');
    }
  };

  const numberText = details ? formatPan(details.number) : `•••• •••• •••• ${card.last4}`;
  const cvv = details ? details.cvv : '•••';
  const holder = (details?.holder || card.holder || 'YOUR NAME').toUpperCase();

  const flip = () => !mock && setFlipped((f) => !f);

  return (
    <div className="card-block">
      <div
        className={`credit-card ${flipped ? 'flipped' : ''} ${card.frozen ? 'is-frozen' : ''} ${
          mock ? 'is-mock' : ''
        }`}
        onClick={flip}
        onKeyDown={
          mock
            ? undefined
            : (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  flip();
                }
              }
        }
        role={mock ? undefined : 'button'}
        tabIndex={mock ? undefined : 0}
        aria-label={mock ? 'Nova card preview' : 'Nova card, click to flip'}
      >
        <div className="card-inner">
          <div className={`card-face card-front ${flipped ? '' : 'visible'}`}>
            <div className="card-row card-top">
              <span className="chip" aria-hidden="true" />
              <svg className="waves" width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M6.5 9a6.5 6.5 0 0 1 0 6" stroke="rgba(255,255,255,.9)" strokeWidth="1.7" strokeLinecap="round" />
                <path d="M10 6.4a10.5 10.5 0 0 1 0 11.2" stroke="rgba(255,255,255,.75)" strokeWidth="1.7" strokeLinecap="round" />
                <path d="M13.5 3.8a14.5 14.5 0 0 1 0 16.4" stroke="rgba(255,255,255,.6)" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </div>

            <div className="card-number">{numberText}</div>

            <div className="card-row card-bottom">
              <div className="card-field">
                <span className="card-label">Card holder</span>
                <span className="card-value">{holder}</span>
              </div>
              <div className="card-field">
                <span className="card-label">Expires</span>
                <span className="card-value">
                  {card.expMonth}/{card.expYear}
                </span>
              </div>
              <div className="card-brand">
                nova<span>pay</span>
              </div>
            </div>
          </div>

          <div className={`card-face card-back ${flipped ? 'visible' : ''}`}>
            <div className="stripe" />
            <div className="cvv-row">
              <span className="cvv-label">CVV</span>
              <span className="cvv-box">{cvv}</span>
            </div>
            <p className="card-back-note">
              {details
                ? 'Authorized signature — keep this card safe.'
                : 'Reveal card details to see the CVV.'}
            </p>
            <div className="card-brand card-brand-back">
              nova<span>pay</span>
            </div>
          </div>
        </div>

        {card.frozen && (
          <div className="frost-overlay">
            <span className="frost-icon">❄️</span>
            Card frozen
          </div>
        )}
      </div>

      {!mock && (
        <>
          <div className="card-controls">
            <button className="btn btn-ghost btn-sm" onClick={toggleReveal} disabled={busy}>
              {busy ? 'Revealing…' : details ? 'Hide details' : 'Reveal details'}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={copyNumber} disabled={!details}>
              Copy number
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setFlipped((f) => !f)}>
              {flipped ? 'Show front' : 'Show back'}
            </button>
          </div>
          <p className="card-hint">Click the card to flip · details auto-hide after 25s</p>
        </>
      )}
    </div>
  );
}
