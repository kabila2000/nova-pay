import { useState } from 'react';
import { api } from './api.js';
import CreditCard from './CreditCard.jsx';
import Logo from './Logo.jsx';

const MOCK_CARD = {
  holder: 'YOUR NAME',
  last4: '0200',
  expMonth: '12',
  expYear: '31',
  frozen: false,
  limitCents: 20000,
  owedCents: 0,
  availableCents: 20000,
};

const FEATURES = [
  { icon: '⚡', title: 'Instant issuance', text: 'Your card number is generated the moment you sign up.' },
  { icon: '🎁', title: '$200 welcome credit', text: 'Applied to your new card automatically — spend it right away.' },
  { icon: '🔒', title: 'Freeze anytime', text: 'One tap locks the card. Another unlocks it.' },
];

export default function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('signup');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const switchMode = (next) => {
    setMode(next);
    setError('');
  };

  // One click, no form: a fresh account with a simulated $200 card.
  const useDemo = async () => {
    setError('');
    setDemoBusy(true);
    try {
      const data = await api('/api/auth/demo', { method: 'POST' });
      onAuth(data, true);
    } catch (err) {
      setError(err.message);
    } finally {
      setDemoBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data =
        mode === 'signup'
          ? await api('/api/auth/signup', { method: 'POST', body: form })
          : await api('/api/auth/login', {
              method: 'POST',
              body: { email: form.email, password: form.password },
            });
      onAuth(data, mode === 'signup');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <header className="hero-top">
          <Logo size={30} />
        </header>

        <div className="hero-body">
          <span className="pill">✨ $200 welcome credit</span>
          <h1>
            Get a digital credit card.
            <br />
            <span className="grad-text">$200 on us</span> when you sign up.
          </h1>
          <p className="hero-sub">
            Nova issues your card instantly — no credit check, no waiting, no plastic. Your welcome
            credit is on the card the second your account is created.
          </p>

          <ul className="feature-list">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <span className="feature-icon">{f.icon}</span>
                <div>
                  <strong>{f.title}</strong>
                  <span>{f.text}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="hero-card">
          <CreditCard card={MOCK_CARD} mock />
        </div>

        <footer className="hero-foot">
          Nova is a demo experience — cards, limits and funds are simulated.
        </footer>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="auth-tabs" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={mode === 'signup' ? 'active' : ''}
              onClick={() => switchMode('signup')}
            >
              Sign up
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'active' : ''}
              onClick={() => switchMode('login')}
            >
              Log in
            </button>
          </div>

          <h2>{mode === 'signup' ? 'Claim your $200 card' : 'Welcome back'}</h2>
          <p className="muted">
            {mode === 'signup' ? 'Takes less than a minute.' : 'Log in to your Nova account.'}
          </p>

          <form onSubmit={submit} noValidate>
            {mode === 'signup' && (
              <label className="field">
                <span>Full name</span>
                <input
                  className="input"
                  type="text"
                  autoComplete="name"
                  placeholder="Ada Lovelace"
                  value={form.name}
                  onChange={set('name')}
                  required
                />
              </label>
            )}

            <label className="field">
              <span>Email</span>
              <input
                className="input"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={set('email')}
                required
              />
            </label>

            <label className="field">
              <span>Password</span>
              <span className="input-wrap">
                <input
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  placeholder="At least 8 characters"
                  value={form.password}
                  onChange={set('password')}
                  required
                />
                <button
                  type="button"
                  className="eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </span>
            </label>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? 'One moment…' : mode === 'signup' ? 'Create my card — get $200' : 'Log in'}
            </button>
          </form>

          <button
            type="button"
            className="btn btn-ghost btn-block demo-btn"
            onClick={useDemo}
            disabled={demoBusy || busy}
          >
            {demoBusy ? 'Creating your demo card…' : '💳 Use a demo card'}
          </button>

          <p className="fine-print">
            Demo app · no real money · no credit check · no credit reporting.
          </p>
        </div>
      </section>
    </div>
  );
}
