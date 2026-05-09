import { useNavigate } from 'react-router-dom';
import { CornerBrackets } from '../../components';
import styles from './WelcomeScreen.module.css';

const RANK_CHIPS = [
  { label: 'E \u2014 Initiate', color: '#00b8ff' },
  { label: 'D \u2014 Tracker', color: '#00ff88' },
  { label: 'C \u2014 Hunter', color: '#3a9aff' },
  { label: 'B \u2014 Elite', color: '#7ec8e8' },
  { label: 'A \u2014 Apex', color: '#ffc040' },
  { label: 'S \u2014 Sovereign', color: '#ff3a5c' },
];

export function WelcomeScreen() {
  const navigate = useNavigate();

  return (
    <div className={styles.screen}>
      {/* Hero art */}
      <div className={styles.heroArt}>
        <svg viewBox="0 0 430 280" width="100%" height="100%" aria-hidden="true" fill="none">
          <circle cx="215" cy="140" r="180" stroke="#0d0d22" strokeWidth="0.5" />
          <circle cx="215" cy="140" r="120" stroke="#0d0d22" strokeWidth="0.5" />
          <circle cx="215" cy="140" r="60" stroke="#141425" strokeWidth="0.5" />
          <line x1="35" y1="140" x2="395" y2="140" stroke="#0d0d22" strokeWidth="0.4" />
          <line x1="215" y1="-40" x2="215" y2="320" stroke="#0d0d22" strokeWidth="0.4" />
          <polygon points="215,60 260,100 260,180 215,220 170,180 170,100" stroke="#1a1a35" strokeWidth="0.5" />
          {/* S sigil */}
          <circle cx="215" cy="140" r="38" stroke="#ff3a5c" strokeWidth="1" opacity="0.4" />
          <circle cx="215" cy="140" r="28" stroke="#ff3a5c" strokeWidth="0.5" opacity="0.25" />
          <text x="215" y="148" textAnchor="middle" dominantBaseline="middle"
            fill="#ff3a5c" fontSize="24" fontWeight="700" opacity="0.6"
            fontFamily="monospace">S</text>
        </svg>
        <div className={styles.scanOverlay} />
        <CornerBrackets color="#00b8ff" />
      </div>

      {/* Scrollable content */}
      <div className={styles.content}>
        <div className={styles.spacer} />

        {/* Rank chips */}
        <div className={styles.rankStrip}>
          {RANK_CHIPS.map(c => (
            <span key={c.label} className={styles.rchip} style={{ color: c.color }}>
              {c.label}
            </span>
          ))}
        </div>

        <h1 className={styles.headline}>
          Your body is a<br />
          <span className={styles.accent}>leveling system.</span>
        </h1>
        <p className={styles.sub}>
          Train in real life. Earn stats. Unlock hidden skills.
          The system tracks everything.
        </p>

        <button className={styles.btnPrimary} onClick={() => navigate('/auth/signup')}>
          Begin assessment
        </button>
        <button className={styles.btnGhost} onClick={() => navigate('/auth/login')}>
          I already have an account
        </button>
      </div>
    </div>
  );
}
