import { usd, shortDate, timeOf } from './format.js';

const CATEGORY_ICONS = {
  Streaming: '🎬',
  Transport: '🚗',
  'Food & drink': '☕',
  Shopping: '🛍️',
  Gaming: '🎮',
  Technology: '📱',
  Other: '🛒',
};

function iconFor(t) {
  if (t.type === 'bonus') return '🎁';
  if (t.type === 'payment') return '💳';
  return CATEGORY_ICONS[t.category] ?? '🛒';
}

export default function TransactionList({ transactions, loading }) {
  return (
    <section className="panel tx-panel">
      <div className="panel-head">
        <h2>Activity</h2>
        <span className="muted">
          {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}
        </span>
      </div>

      {loading ? (
        <div className="tx-skeleton" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div className="sk-row" key={i} />
          ))}
        </div>
      ) : transactions.length === 0 ? (
        <div className="empty">
          <span>🧾</span>
          <p>No activity yet. Try a test purchase to see it here.</p>
        </div>
      ) : (
        <ul className="tx-list">
          {transactions.map((t) => {
            const positive = t.amountCents > 0;
            const label =
              t.type === 'bonus'
                ? 'Welcome credit'
                : t.type === 'payment'
                  ? `Payment · ${shortDate(t.createdAt)} · ${timeOf(t.createdAt)}`
                  : `${t.category} · ${shortDate(t.createdAt)} · ${timeOf(t.createdAt)}`;
            return (
              <li
                key={t.id}
                className={`tx-row ${positive ? 'tx-positive' : ''} ${
                  t.type === 'bonus' ? 'tx-bonus' : ''
                }`}
              >
                <span className="tx-icon">{iconFor(t)}</span>
                <span className="tx-meta">
                  <strong>{t.merchant}</strong>
                  <span>{label}</span>
                </span>
                <span className={`tx-amount ${positive ? 'good' : 'bad'}`}>
                  {positive ? '+' : '−'}
                  {usd(Math.abs(t.amountCents))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
