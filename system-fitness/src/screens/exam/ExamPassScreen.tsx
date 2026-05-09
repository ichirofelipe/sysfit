import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { Rank } from '../../domain/types';
import { getNextManualExamTarget } from '../../lib/formulas';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression, writeProgressionSnapshot } from '../../services/sessionPersistence';
import { promoteSupabaseRank } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import { CornerBrackets } from '../../components';
import styles from './ExamPassScreen.module.css';

const RANK_TITLES: Record<Rank, string> = {
  E: 'Unranked Hunter',
  D: 'Initiate',
  C: 'Hunter',
  B: 'Elite Hunter',
  A: 'Apex Hunter',
  S: 'Apex Sovereign',
  SS: 'National Level',
  SSS: 'National Elite',
  Monarch: '??? Monarch',
};

const RANK_UNLOCKS: Record<Rank, string[]> = {
  E: ['First mission board active', 'System observes your training'],
  D: ['Clan browser and joining access', 'Async clan chat enabled', 'Rank-up share card', 'Skill Slot 2 unlocked'],
  C: ['Skill Slot 3 unlocked', 'Weight tracking begins (logged per set)', 'Clan weekly goals active', 'Skill evolution path enabled'],
  B: ['Skill Slot 4 unlocked', 'Emote unlock', 'Title modifiers available', 'Clan wars access'],
  A: ['Skill Slot 5 unlocked', 'Clan creation (premium)', 'Mentor badge on profile', 'Global activity feed Layer 1'],
  S: ['All hidden skills now discoverable', 'Monarch Pass full benefits active', 'Hall of fame eligibility', 'Sovereign title earned'],
  SS: ['Stat cap lifted beyond 100', 'Gold Trust Badge required', 'Skill Slot 6 unlocked', 'Deep classification tier reached'],
  SSS: ['Dominant stat reads ???', 'Skill Slot 7 unlocked', 'National Elite status', 'Deep violet sigil active'],
  Monarch: ['All stats read ???', 'Unlimited skill slots', 'Monarch Pass full benefits', 'Hidden rank achieved'],
};

interface LocationState {
  completionRate?: number;
  blocksDone?: number;
  totalBlocks?: number;
  targetRank?: Rank;
  sqs?: number;
}

export function ExamPassScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAuthStore((state) => state.currentUser);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const state = (location.state as LocationState) ?? {};
  const progression = readProgression();
  const currentRank = progression.rank as Rank;
  const expectedTarget = getNextManualExamTarget(currentRank);
  const requestedTarget = state.targetRank ?? expectedTarget ?? 'D';
  const targetRank: Rank = expectedTarget && requestedTarget !== expectedTarget
    ? expectedTarget
    : requestedTarget;
  const color = getRankTheme(targetRank).c;
  const unlocks = RANK_UNLOCKS[targetRank] ?? [];

  const handleEnterRank = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const prog = readProgression();
      const progressRank = prog.rank as Rank;
      const nextTarget = getNextManualExamTarget(progressRank);
      const alreadyPromoted = progressRank === targetRank;

      if (!alreadyPromoted && (!nextTarget || targetRank !== nextTarget)) {
        navigate('/exam/intro', { replace: true });
        return;
      }

      if (currentUser?.id) {
        await promoteSupabaseRank(currentUser.id, targetRank);
      } else if (!alreadyPromoted) {
        writeProgressionSnapshot({ ...prog, rank: targetRank });
      }

      navigate('/exam/cinematic', { replace: true, state: { targetRank } });
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'We could not finalize your rank promotion just yet. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.screen}>
      <div className={styles.scanLines} />
      <CornerBrackets color={color} />

      <div className={styles.topBar}>
        <span className={styles.sysTag}>// RANK EXAM - COMPLETE</span>
      </div>

      <div className={styles.hexSection}>
        <div className={styles.hexRing}>
          <svg className={styles.hexSvg} viewBox="0 0 120 110" fill="none">
            <polygon
              points="60,4 108,30 108,80 60,106 12,80 12,30"
              stroke={color}
              strokeWidth="1"
              strokeDasharray="8 4"
              fill={`${color}10`}
            />
          </svg>
          <span className={styles.rankLetter} style={{ color }}>{targetRank}</span>
        </div>
        <h1 className={styles.passTitle} style={{ color }}>Rank {targetRank} Unlocked</h1>
        <p className={styles.passSub}>Examination passed - Well done, Hunter</p>
        {state.sqs !== undefined && (
          <p
            style={{
              fontSize: 11,
              color: '#00ff88',
              marginTop: 4,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.1em',
            }}
          >
            SQS {state.sqs} - {state.blocksDone}/{state.totalBlocks} blocks completed
          </p>
        )}
      </div>

      <p
        style={{
          fontSize: 10,
          color,
          textAlign: 'center',
          letterSpacing: '0.15em',
          fontFamily: 'var(--font-mono)',
          marginBottom: 8,
        }}
      >
        {RANK_TITLES[targetRank]}
      </p>

      <div className={styles.unlocksCard}>
        <p className={styles.unlocksLabel}>// Unlocked at Rank {targetRank}</p>
        {unlocks.map((unlock, index) => (
          <div key={index} className={styles.unlockRow}>
            <span className={styles.unlockCheck} style={{ color }}>+</span>
            <span className={styles.unlockText}>{unlock}</span>
          </div>
        ))}
      </div>

      {submitError && (
        <p
          style={{
            marginTop: 12,
            marginBottom: 0,
            textAlign: 'center',
            color: '#ff6b6b',
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          {submitError}
        </p>
      )}

      <button
        className={styles.enterBtn}
        onClick={handleEnterRank}
        disabled={isSubmitting}
        style={{ borderColor: color, color, opacity: isSubmitting ? 0.6 : 1 }}
      >
        <span className={styles.btnShimmer} />
        {isSubmitting ? 'Finalizing Rank...' : `Enter Rank ${targetRank}`}
      </button>

      {targetRank === 'S' && (
        <button
          className={styles.enterBtn}
          onClick={() => navigate('/social/hall-of-fame')}
          style={{ borderColor: 'var(--color-b1)', color: 'var(--color-text-secondary)', marginTop: 10 }}
        >
          <span className={styles.btnShimmer} />
          View Hall of Fame →
        </button>
      )}
    </div>
  );
}
