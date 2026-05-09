import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSessionStore } from '../../stores/useSessionStore';
import type { RankExamTemplate, Rank, ExperienceTier } from '../../domain/types';
import { computeSQSv5 } from '../../lib/formulas';
import { applySessionProgression, applySessionFatigue, persistAdaptationProfile, persistFeedback, resetPauseTracking } from '../../services/sessionPersistence';
import { CornerBrackets } from '../../components';
import styles from './ExamActiveScreen.module.css';

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Map target rank to appropriate session tier for difficulty scaling */
const RANK_TO_TIER: Record<Rank, ExperienceTier> = {
  E: 'foundation',
  D: 'starter',
  C: 'builder',
  B: 'challenger',
  A: 'performance',
  S: 'performance',
  SS: 'performance',
  SSS: 'performance',
  Monarch: 'performance',
};

interface LocationState {
  examTemplate?: RankExamTemplate;
}

export function ExamActiveScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const locState = (location.state as LocationState) ?? {};

  const sv3 = useSessionStore(s => s.sessionV3);
  const startSessionV3 = useSessionStore(s => s.startSessionV3);
  const setPhase = useSessionStore(s => s.setPhase);
  const completeSet = useSessionStore(s => s.completeSet);
  const advanceBlock = useSessionStore(s => s.advanceBlock);
  const tickRest = useSessionStore(s => s.tickRest);
  const tickElapsed = useSessionStore(s => s.tickElapsed);
  const endSession = useSessionStore(s => s.endSession);

  const [diffSelection, setDiffSelection] = useState<string | null>(null);

  // Initialise exam as a session using the exam template's blocks
  useEffect(() => {
    const template = locState.examTemplate;
    if (!sv3 && template) {
      const tier = RANK_TO_TIER[template.targetRank] ?? 'builder';
      startSessionV3('exam', {
        id: template.id,
        workoutType: 'full-body',
        label: `Rank ${template.targetRank} Exam`,
        description: 'Rank evaluation session',
        estimatedMinutes: Math.round(template.blocks.length * 7),
        blocks: template.blocks,
        equipment: template.requiredEquipment,
        tier,
        rpeRange: [7, 9],
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Elapsed timer
  useEffect(() => {
    if (!sv3 || sv3.isPaused) return;
    if (sv3.phase === 'block-active' || sv3.phase === 'resting') {
      const id = setInterval(tickElapsed, 1000);
      return () => clearInterval(id);
    }
  }, [sv3?.phase, sv3?.isPaused, tickElapsed]);

  // Rest countdown
  useEffect(() => {
    if (!sv3 || sv3.phase !== 'resting') return;
    const id = setInterval(tickRest, 1000);
    return () => clearInterval(id);
  }, [sv3?.phase, tickRest]);

  useEffect(() => {
    if (sv3?.phase === 'resting' && sv3.restSecondsRemaining <= 0) {
      setPhase('block-active');
    }
  }, [sv3?.phase, sv3?.restSecondsRemaining, setPhase]);

  const handleExamComplete = useCallback(() => {
    if (!sv3) return;
    const blocksDone = sv3.blocks.filter(b => b.done).length;
    const completionRate = sv3.totalBlocks > 0 ? blocksDone / sv3.totalBlocks : 0;
    const template = locState.examTemplate;

    // Compute SQS v5 for exam pass/fail evaluation
    const justRightCount = sv3.difficultyFeedback.filter(f => f === 'just-right').length;
    const medianRest = sv3.templateBlocks.length > 0
      ? sv3.templateBlocks.reduce((s, b) => s + b.restSeconds, 0) / sv3.templateBlocks.length
      : 60;
    const sqs = computeSQSv5({
      blocksDone,
      totalBlocks: sv3.totalBlocks,
      justRightRatings: justRightCount,
      totalRatings: sv3.difficultyFeedback.length,
      totalPauseDurationSeconds: sv3.totalPauseDurationSeconds,
      prescribedRestPerSetSeconds: medianRest,
      setsCompleted: sv3.blocks.reduce((s, b) => s + b.completedSets, 0),
    });

    const minCompletionRate = template?.passConditions.minBlockCompletionRate ?? 0.7;
    const minSqs = template?.passConditions.minSQS ?? 55;
    const passed = completionRate >= minCompletionRate && sqs >= minSqs;

    // Persist exam session results
    if (sv3.difficultyFeedback.length > 0) persistFeedback(sv3.difficultyFeedback);
    persistAdaptationProfile(sv3.difficultyFeedback, completionRate, 'full-body');
    applySessionFatigue(blocksDone);
    applySessionProgression(sv3.xpEarned, blocksDone, 'full-body', sqs, sv3.difficultyFeedback);
    resetPauseTracking();
    endSession();
    navigate(passed ? '/exam/cinematic' : '/exam/fail', {
      state: {
        completionRate, blocksDone,
        totalBlocks: sv3.totalBlocks,
        targetRank: template?.targetRank,
        sqs,
        minSqs,
        minCompletionRate,
      },
    });
  }, [sv3, locState.examTemplate, endSession, navigate]);

  if (!sv3) {
    return (
      <div className={styles.screen}>
        <div className={styles.scanLines} />
        <CornerBrackets color="#ff7a20" />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <p style={{ color: 'rgba(216,90,48,0.55)', fontSize: 12 }}>No exam loaded. Return to exam intro.</p>
        </div>
      </div>
    );
  }

  const currentBlock = sv3.blocks[sv3.currentBlockIndex];
  const elapsed = sv3.elapsedSeconds;
  const progressPct = sv3.totalBlocks > 0
    ? (sv3.blocks.filter(b => b.done).length / sv3.totalBlocks) * 100
    : 0;
  const template = locState.examTemplate;

  // ── Block Active ──
  if (sv3.phase === 'block-active' && currentBlock) {
    const setNum = currentBlock.completedSets + 1;
    return (
      <div className={styles.screen}>
        <div className={styles.scanLines} />
        <CornerBrackets color="#ff7a20" />
        <div className={styles.topBar}>
          <span className={styles.sysTag}>// RANK EXAM · ACTIVE</span>
          <span className={styles.taskIdx}>BLOCK {sv3.currentBlockIndex + 1}/{sv3.totalBlocks}</span>
        </div>
        <div className={styles.progressTrack}>
          <div className={styles.progressFill} style={{ width: `${progressPct}%` }}>
            <div className={styles.progressShimmer} />
          </div>
        </div>
        <div className={styles.taskSection}>
          <p className={styles.taskLabel}>Exercise {sv3.currentBlockIndex + 1} of {sv3.totalBlocks}</p>
          <h2 className={styles.taskName}>{currentBlock.exerciseName}</h2>
          <p style={{ fontSize: 12, color: 'rgba(216,90,48,0.55)', marginTop: 4 }}>
            Set {setNum} of {currentBlock.targetSets} · {currentBlock.targetReps} reps · {currentBlock.restSeconds}s rest
          </p>
        </div>
        <div className={styles.countdownSection}>
          <p className={styles.countdownLabel}>Elapsed</p>
          <p className={styles.countdown}>{formatTime(elapsed)}</p>
        </div>
        <div className={styles.statsRow}>
          <div className={styles.statBox}>
            <p className={styles.statVal}>{sv3.blocks.filter(b => b.done).length}</p>
            <p className={styles.statKey}>blocks done</p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statVal}>+{sv3.xpEarned}</p>
            <p className={styles.statKey}>XP earned</p>
          </div>
        </div>
        <div className={styles.statusCard}>
          <p className={styles.statusLabel}>// Exam status</p>
          <div className={styles.statusRow}>
            <span className={styles.statusKey}>Target rank</span>
            <span className={styles.statusVal} style={{ color: '#ff7a20' }}>Rank {template?.targetRank ?? '?'}</span>
          </div>
          <div className={styles.statusRow}>
            <span className={styles.statusKey}>Pass threshold</span>
            <span className={styles.statusVal}>{Math.round((template?.passConditions.minBlockCompletionRate ?? 0.7) * 100)}% blocks</span>
          </div>
          <div className={styles.statusRow}>
            <span className={styles.statusKey}>Difficulty</span>
            <span className={styles.statusVal}>{template?.difficultyScalar ?? 1.0}×</span>
          </div>
        </div>
        <div className={styles.controls}>
          <button className={styles.completeBtn} onClick={completeSet}>
            <span className={styles.completeBtnShimmer} />
            Set done
          </button>
          <button className={styles.abandonBtn} onClick={() => { endSession(); navigate('/missions'); }}>
            Abandon exam
          </button>
        </div>
      </div>
    );
  }

  // ── Resting ──
  if (sv3.phase === 'resting' && currentBlock) {
    const isDone = currentBlock.completedSets >= currentBlock.targetSets;
    if (isDone) setTimeout(() => setPhase('block-complete'), 0);
    return (
      <div className={styles.screen}>
        <div className={styles.scanLines} />
        <CornerBrackets color="#ff7a20" />
        <div className={styles.topBar}>
          <span className={styles.sysTag}>// EXAM · REST</span>
          <span className={styles.taskIdx}>{formatTime(sv3.restSecondsRemaining)}</span>
        </div>
        <div className={styles.countdownSection} style={{ marginTop: 40 }}>
          <p className={styles.countdownLabel}>How was that set?</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {(['too-easy', 'just-right', 'too-hard'] as const).map(fb => (
              <button
                key={fb}
                onClick={() => setDiffSelection(fb)}
                style={{
                  flex: 1, padding: '10px 4px', borderRadius: 6,
                  background: diffSelection === fb ? '#ff7a20' : 'transparent',
                  border: `0.5px solid ${diffSelection === fb ? '#ff7a20' : 'rgba(216,90,48,0.3)'}`,
                  color: diffSelection === fb ? '#fff' : 'rgba(216,90,48,0.55)',
                  fontSize: 11, cursor: 'pointer', fontFamily: 'var(--font-sans)',
                }}
              >
                {fb === 'too-easy' ? 'Easy' : fb === 'just-right' ? 'Right' : 'Hard'}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.controls} style={{ marginTop: 'auto' }}>
          <button className={styles.completeBtn} onClick={() => setPhase('block-active')}>
            <span className={styles.completeBtnShimmer} />
            Continue ({formatTime(sv3.restSecondsRemaining)} rest)
          </button>
        </div>
      </div>
    );
  }

  // ── Block Complete ──
  if (sv3.phase === 'block-complete') {
    const isLast = sv3.currentBlockIndex + 1 >= sv3.totalBlocks;
    return (
      <div className={styles.screen}>
        <div className={styles.scanLines} />
        <CornerBrackets color="#ff7a20" />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <p style={{ fontSize: 9, color: '#ff7a20', letterSpacing: '0.2em', fontFamily: 'var(--font-mono)', marginBottom: 12 }}>// Block complete</p>
          <svg viewBox="0 0 80 80" style={{ width: 64, height: 64, marginBottom: 14 }}>
            <polygon points="40,4 72,22 72,58 40,76 8,58 8,22" fill="rgba(216,90,48,0.08)" stroke="#ff7a20" strokeWidth="1.5"/>
            <path d="M28 40 L36 48 L54 30" fill="none" stroke="#ff7a20" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <h2 style={{ color: '#F0997B', fontSize: 18, marginBottom: 4 }}>Block {sv3.currentBlockIndex + 1} done</h2>
          <p style={{ color: 'rgba(216,90,48,0.55)', fontSize: 11, marginBottom: 24 }}>+{sv3.blockXpEarned} XP</p>
          <button
            className={styles.completeBtn}
            onClick={() => { if (isLast) handleExamComplete(); else advanceBlock(); }}
            style={{ width: '100%' }}
          >
            <span className={styles.completeBtnShimmer} />
            {isLast ? 'Submit exam' : 'Next block'}
          </button>
        </div>
      </div>
    );
  }

  // ── Pre-session / fallback ──
  return (
    <div className={styles.screen}>
      <div className={styles.scanLines} />
      <CornerBrackets color="#ff7a20" />
      <div className={styles.topBar}>
        <span className={styles.sysTag}>// RANK EXAM · PREPARING</span>
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, padding: 24 }}>
        <p style={{ color: '#F0997B', fontSize: 14 }}>Exam ready</p>
        <p style={{ color: 'rgba(216,90,48,0.55)', fontSize: 11, textAlign: 'center' }}>
          {template?.blocks.length ?? 0} blocks · Rank {template?.targetRank} evaluation
        </p>
        <button className={styles.completeBtn} onClick={() => setPhase('block-active')} style={{ width: '100%' }}>
          <span className={styles.completeBtnShimmer} />
          Start exam
        </button>
      </div>
    </div>
  );
}
