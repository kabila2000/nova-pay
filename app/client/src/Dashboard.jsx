import { useEffect, useRef, useState } from 'react';
import { api, createDepositIntent, confirmDeposit } from './api.js';
import { usd, firstName, WELCOME_BONUS_CENTS } from './format.js';
import { loadFlutterwave, openFlutterwaveCheckout } from './flutterwave.jsx';
import CreditCard from './CreditCard.jsx';
import QuickPurchase from './QuickPurchase.jsx';
import TransactionList from './TransactionList.jsx';
import PaymentModal from './PaymentModal.jsx';
import DepositModal from './DepositModal.jsx';
import StripeModal from './StripeModal.jsx';
import Logo from './Logo.jsx';

export default function Dashboard({ session, onLogout, notify }) {
  const [card, setCard] = useState(session.card);
  const [transactions, setTransactions] = useState([]);
  const [txLoading, setTxLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositError, setDepositError] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [flutterwaveReady, setFlutterwaveReady] = useState(false);
  const [depositComplete, setDepositComplete] = useState(false);
  const [flutterwaveConfig, setFlutterwaveConfig] = useState(null);
  const [stripeOpen, setStripeOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await api('/api/transactions');
        if (alive) setTransactions(d.transactions);
      } catch (err) {
        if (alive) notify(err.message, 'error');
      } finally {
        if (alive) setTxLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [notify]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const config = await api('/api/deposit/config');
        if (alive) {
          setFlutterwaveConfig(config);
          setFlutterwaveReady(true);
        }
      } catch {
        // Flutterwave not configured — deposit will show an error
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const applyResult = (res) => {
    setCard(res.card);
    if (res.transaction) setTransactions((t) => [res.transaction, ...t]);
  };

  const purchase = async (merchant, amountCents, category) => {
    try {
      const res = await api('/api/purchases', {
        method: 'POST',
        body: { merchant, amountCents, category },
      });
      applyResult(res);
      notify(`Approved — ${merchant} · ${usd(amountCents)}`, 'success');
      return true;
    } catch (err) {
      notify(err.message, 'error');
      return false;
    }
  };

  const toggleFreeze = async () => {
    try {
      const res = await api('/api/card/freeze', {
        method: 'POST',
        body: { frozen: !card.frozen },
      });
      setCard(res.card);
      notify(
        res.card.frozen
          ? 'Card frozen — new payments will be declined'
          : 'Card unfrozen — ready to spend',
        'info'
      );
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const pay = async (amountCents) => {
    try {
      const res = await api('/api/payments', { method: 'POST', body: { amountCents } });
      applyResult(res);
      notify(`Payment received — ${usd(amountCents)}`, 'success');
      return true;
    } catch (err) {
      notify(err.message, 'error');
      return false;
    }
  };

  const submitDeposit = async () => {
    const cents = Math.round(parseFloat(depositAmount) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      setDepositError('Enter an amount greater than $0.00.');
      return;
    }
    if (!flutterwaveConfig) {
      setDepositError('Flutterwave is not configured on the server.');
      return;
    }
    setDepositBusy(true);
    setDepositError('');
    try {
      const intent = await createDepositIntent({ amountCents: cents });
      const redirectUrl = `${window.location.origin}/deposit/callback`;

      const response = await openFlutterwaveCheckout({
        publicKey: flutterwaveConfig.publicKey,
        txRef: intent.txRef,
        amount: intent.amount,
        currency: 'USD',
        email: session.user.email,
        fullName: session.user.name,
        redirectUrl,
        onClose: () => {
          setDepositBusy(false);
        },
      });

      if (response && response.status === 'successful') {
        setDepositComplete(true);
        const res = await confirmDeposit({ txRef: intent.txRef });
        setCard(res.card);
        notify(`Deposited ${usd(cents)} to your card.`, 'success');
      } else {
        throw new Error('Deposit was not successful.');
      }
    } catch (err) {
      setDepositError(err.message || 'Deposit failed.');
      setDepositBusy(false);
    }
  };

  const fillPct =
    card.limitCents > 0
      ? Math.max(2, Math.min(100, (card.availableCents / card.limitCents) * 100))
      : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Logo size={26} />
          <div className="topbar-right">
            <span className="greeting">Hi, {firstName(session.user.name)}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setStripeOpen(true)}>
              ⚡ Stripe
            </button>
            <button className="btn btn-ghost btn-sm" onClick={onLogout}>
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard">
        <div className="dash-row dash-row-top">
          <section className="panel card-panel">
            <div className="panel-head">
              <h2>Your card</h2>
              <div className="chip-row">
                {card.mode === 'stripe' && (
                  <span className="status-chip chip-stripe" title="Issued through Stripe">
                    ⚡ Stripe · {card.stripeMode === 'live' ? 'live' : 'test'}
                  </span>
                )}
                <span className={`status-chip ${card.frozen ? 'chip-frozen' : 'chip-active'}`}>
                  {card.frozen ? '❄️ Frozen' : '● Active'}
                </span>
              </div>
            </div>
            <CreditCard card={card} notify={notify} />
          </section>

          <section className="panel stats-panel">
            <span className="eyebrow">Available to spend</span>
            <div className="available-hero">{usd(card.availableCents)}</div>

            <div className="credit-bar" aria-hidden="true">
              <div className="credit-bar-fill" style={{ width: `${fillPct}%` }} />
            </div>

            <div className="stats-row">
              <div className="stat">
                <span>Card balance</span>
                <strong>{usd(card.balanceCents ?? 0)}</strong>
              </div>
              <div className="stat">
                <span>Welcome bonus</span>
                <strong className="good">+{usd(WELCOME_BONUS_CENTS)}</strong>
              </div>
              <div className="stat">
                <span>Current balance</span>
                <strong>{usd(card.owedCents)}</strong>
              </div>
            </div>

            <div className="stats-actions">
              <button className="btn btn-primary" onClick={() => setDepositOpen(true)}>
                Add funds
              </button>
              <button
                className="btn btn-primary"
                onClick={() => setPayOpen(true)}
                disabled={card.owedCents === 0}
              >
                Make a payment
              </button>
              <button className="btn btn-ghost" onClick={toggleFreeze}>
                {card.frozen ? 'Unfreeze card' : 'Freeze card'}
              </button>
            </div>

            <p className="stats-note">
              💳 Add real money with Flutterwave (card, mobile money, bank transfer), then spend it.
              Every purchase is screened for fraud.
            </p>
          </section>
        </div>

        <div className="dash-row dash-row-bottom">
          <QuickPurchase card={card} onPurchase={purchase} notify={notify} />
          <TransactionList transactions={transactions} loading={txLoading} />
        </div>
      </main>

      <PaymentModal open={payOpen} card={card} onClose={() => setPayOpen(false)} onSubmit={pay} />

      <StripeModal
        open={stripeOpen}
        onClose={() => setStripeOpen(false)}
        notify={notify}
        onCardChange={setCard}
      />

      <DepositModal
        open={depositOpen}
        onClose={() => setDepositOpen(false)}
        amount={depositAmount}
        setAmount={setDepositAmount}
        busy={depositBusy}
        error={depositError}
        flutterwaveReady={flutterwaveReady}
        flutterwaveConfig={flutterwaveConfig}
        depositComplete={depositComplete}
        onSubmit={submitDeposit}
        onComplete={() => setDepositOpen(false)}
      />
    </div>
  );
}
