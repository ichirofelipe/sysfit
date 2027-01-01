import { LogoutButton } from '../../components/LogoutButton';
import { getTrial, MOVES } from '../../lib/trials';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HighTierStatsPanel, RankSigil } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { markSRankPreviewSeen } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import { useHunterStart } from './useHunterStart';
import styles from './SRankPreviewScreen.module.css';

export function SRankPreviewScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const {rank} = useHunterStart();
  const setUser = useAuthStore((state) => state.setUser);
  const [saving, setSaving] = useState(false);

  const exam=getTrial('A','rank','')!;
  const sRank = getRankTheme('S');

  async function handleContinue() {
    if (saving) return;
    setSaving(true);

    try {
      if (currentUser?.id) {
        await markSRankPreviewSeen(currentUser.id);
        if(useAuthStore.getState().currentUser?.id!==currentUser.id)return;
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
          Start at Rank {rank}. Play right away and measure your stats when you’re ready. Each promotion takes a camera-checked exam.
        </p>

        <HighTierStatsPanel
          accent={sRank.c}
          mode="S"
          title="Rank S exam"
          rows={exam.movements.map((move,i)=>({
            label:(i+1)+' · '+MOVES[move].name,value:exam.goals[i]+' '+MOVES[move].unit,
          }))}
          footerLabel="Stage limit"
          footerValue="4 min"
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
          {saving ? 'Loading...' : 'Set up your hunter'}
        </button>
        <LogoutButton/>
      </div>
    </div>
  );
}
