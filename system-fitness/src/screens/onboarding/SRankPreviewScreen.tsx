import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, HighTierStatsPanel, RankSigil, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { markSRankPreviewSeen } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './SRankPreviewScreen.module.css';

export function SRankPreviewScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const setUser = useAuthStore((state) => state.setUser);
  const [saving, setSaving] = useState(false);

  const sRank = getRankTheme('S');

  async function handleContinue() {
    if (saving) return;
    setSaving(true);

    try {
      if (currentUser?.id) {
        await markSRankPreviewSeen(currentUser.id);
        setUser({ ...currentUser, hasSeenSRankPreview: true });
      }
    } catch {
      // Continue even if marking fails — don't block onboarding
    }

    navigate('/onboarding/profile', { replace: true });
  }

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
          className={styles.btnContinue}
          style={{
            background: `linear-gradient(135deg, ${sRank.c}dd, ${sRank.c}88)`,
            boxShadow: `0 0 24px ${sRank.c}50`,
          }}
          onClick={handleContinue}
          disabled={saving}
          type="button"
        >
          <span className={styles.btnShimmer} />
          {saving ? 'Loading...' : 'Begin your assessment'}
        </button>
      </div>
    </div>
  );
}
