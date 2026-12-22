import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import AuthScreen from './AuthScreen.jsx';
import Dashboard from './Dashboard.jsx';
import WelcomeOverlay from './WelcomeOverlay.jsx';

function Splash() {
  return (
    <div className="splash">
      <div className="splash-mark" />
      <span>Nova</span>
    </div>
  );
}

function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span className="toast-icon">{t.kind === 'success' ? '✓' : t.kind === 'error' ? '!' : 'i'}</span>
          <span className="toast-msg">{t.message}</span>
          <button className="toast-close" onClick={() => onDismiss(t.id)} aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [booting, setBooting] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [welcome, setWelcome] = useState(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const notify = useCallback(
    (message, kind = 'success') => {
      const id = nextId.current++;
      setToasts((t) => [...t, { id, message, kind }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss]
  );

  useEffect(() => {
    (async () => {
      try {
        setSession(await api('/api/me'));
      } catch {
        // not signed in (or server unreachable) — show the signup screen
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const handleAuth = (data, isNew) => {
    setSession(data);
    if (isNew) setWelcome(data.card.last4);
  };

  const handleLogout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore — we clear local state either way
    }
    setSession(null);
  };

  if (booting) return <Splash />;

  return (
    <>
      {session ? (
        <Dashboard key={session.user.id} session={session} onLogout={handleLogout} notify={notify} />
      ) : (
        <AuthScreen onAuth={handleAuth} />
      )}
      {welcome && <WelcomeOverlay last4={welcome} onClose={() => setWelcome(null)} />}
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
