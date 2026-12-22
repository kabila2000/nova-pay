const CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 53 + 7) % 100}%`,
  top: `${(i * 37 + 11) % 100}%`,
  background: ['#7c6cff', '#22d3ee', '#34d399', '#fbbf24', '#fb7185'][i % 5],
  animationDelay: `${(i % 7) * 0.18}s`,
  animationDuration: `${2.4 + (i % 5) * 0.4}s`,
}));

export default function WelcomeOverlay({ last4, onClose }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Welcome bonus">
      <div className="welcome-card">
        {CONFETTI.map((style, i) => (
          <span key={i} className="confetti" style={style} aria-hidden="true" />
        ))}

        <span className="welcome-emoji" aria-hidden="true">
          🎉
        </span>
        <p className="eyebrow">Welcome to Nova</p>
        <div className="welcome-amount">$200.00</div>
        <p className="welcome-sub">
          Welcome credit added to your new card <strong>•••• {last4}</strong>
        </p>

        <ul className="welcome-list">
          <li>✓ Card issued instantly</li>
          <li>✓ No credit check</li>
          <li>✓ Freeze anytime</li>
        </ul>

        <button className="btn btn-primary btn-block" onClick={onClose} autoFocus>
          Start spending
        </button>
      </div>
    </div>
  );
}
