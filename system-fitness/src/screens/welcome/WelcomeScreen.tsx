import { useNavigate } from 'react-router-dom';
import { CornerBrackets, HighTierStatsPanel, RankSigil, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import styles from './WelcomeScreen.module.css';

export function WelcomeScreen() {
  const navigate = useNavigate();
  const sRank = getRankTheme('S');

  return (
    <div
      className={styles.screen}
      style={{ background: `linear-gradient(170deg, ${sRank.bg} 0%, #060408 100%)` }}
    >
      <ScanLines color="212,83,126" opacity={0.01} />
      <CornerBrackets color={`${sRank.c}35`} />
      <div
        className={styles.radialGlow}
        style={{ background: `radial-gradient(ellipse 80% 60% at 50% 30%, ${sRank.glow} 0%, transparent 70%)` }}
      />

      <div className={styles.content}>
        <div className={styles.badgeWrap}>
          <RankSigil rank="S" size={84} animated={true} />
        </div>

        <div className={styles.rankLabel} style={{ color: sRank.c }}>
          {sRank.label ?? 'Apex Sovereign'}
        </div>

        <h1 className={styles.headline}>
          This is where<br />you're going.
        </h1>

        <p className={styles.sub} style={{ color: sRank.c }}>
          Every session. Every rep. Every day you show up. The system tracks it all and rewards you for it.
        </p>

        <HighTierStatsPanel
          accent={sRank.c}
          mode="S"
          title="Projected S-class stats"
          rows={[
            { label: 'Strength', value: 99 },
            { label: 'Speed', value: 94 },
            { label: 'Stamina', value: 100 },
          ]}
          footerLabel="Recovery"
          footerValue="HIDDEN"
          style={{ marginBottom: 22, maxWidth: 318, width: '100%' }}
        />

        <button
          className={styles.btnPrimary}
          style={{
            background: `linear-gradient(135deg, ${sRank.c}dd, ${sRank.c}88)`,
            boxShadow: `0 0 24px ${sRank.c}50`,
          }}
          onClick={() => navigate('/auth/signup')}
          type="button"
        >
          Begin your assessment
        </button>
        <div className={styles.loginLink}>
          Already a hunter?{' '}
          <span
            className={styles.loginLinkAccent}
            style={{ color: sRank.c }}
            onClick={() => navigate('/auth/login')}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                navigate('/auth/login');
              }
            }}
            role="button"
            tabIndex={0}
          >
            Log in
          </span>
        </div>
      </div>
    </div>
  );
}
