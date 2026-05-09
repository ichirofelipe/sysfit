import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SessionV3State } from '../../stores/useSessionStore';
import type { StatBlock } from '../../domain/types';
import { TIER_LABELS } from '../../lib/formulas';
import { computeSessionStatDeltas, deriveSessionStatEmphasis, STAT_LABELS } from '../../lib/sessionStatFocus';
import { ScanLines, CornerBrackets, FocusBadge, HRMonitor } from '../../components';
import { readProgression, readAdaptationProfile } from '../../services/sessionPersistence';
import styles from './SessionSummaryScreen.module.css';

interface LocationState {
  summaryV3?: SessionV3State;
  awardedXp?: number;
  completionRatio?: number;
}

const WORKOUT_LABEL: Record<string, string> = {
  'upper-body': 'Upper body strength',
  'lower-body': 'Lower body strength',
  'full-body': 'Full body',
  'core-stability': 'Core stability',
  'cardio-endurance': 'Cardio endurance',
  'mobility-recovery': 'Mobility & recovery',
};

function sqsGrade(score: number): string {
  if (score >= 90) return 'Exceptional session';
  if (score >= 75) return 'Great session';
  if (score >= 60) return 'Good session';
  if (score >= 40) return 'Partial session';
  return 'Incomplete session';
}

function deriveInitialRpe(feedback: ('too-easy' | 'just-right' | 'too-hard')[], sqs: number): number {
  if (feedback.length === 0) {
    if (sqs >= 85) return 3;
    if (sqs >= 65) return 4;
    return 2;
  }

  const tooEasy = feedback.filter((value) => value === 'too-easy').length;
  const justRight = feedback.filter((value) => value === 'just-right').length;
  const tooHard = feedback.filter((value) => value === 'too-hard').length;

  if (tooHard > justRight && tooHard >= tooEasy) return 4;
  if (tooEasy > justRight && tooEasy > tooHard) return 2;
  return 3;
}

function rpeDescriptor(rpe: number): string {
  switch (rpe) {
    case 1: return 'Easy';
    case 2: return 'Light';
    case 3: return 'Good';
    case 4: return 'Hard';
    case 5: return 'Max';
    default: return 'Good';
  }
}

function rpeNote(rpe: number): string {
  switch (rpe) {
    case 1: return 'Next prescription will step up the pace slightly.';
    case 2: return 'The system may add volume or load next time.';
    case 3: return 'Next prescription will maintain current intensity.';
    case 4: return 'The system will protect recovery on the next session.';
    case 5: return 'Expect reduced intensity or safer substitutions next run.';
    default: return 'Next prescription will maintain current intensity.';
  }
}

export function SessionSummaryScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState) ?? {};
  const sv3 = state.summaryV3;
  const activeFocusTarget = sv3?.focusTarget ?? null;

  if (!sv3) {
    return (
      <div className={styles.screen}>
        <div className={styles.bg} />
        <ScanLines />
        <div className={styles.scrollContent}>
          <div className={styles.pd}>
            <p className={styles.sysTag}>// Session complete</p>
            <h1 className={styles.title}>Session completed</h1>
            <p style={{ color: 'var(--color-text-secondary)', fontSize: 12, marginBottom: 20 }}>
              No session data available.
            </p>
            <button className={styles.ctaBtn} onClick={() => navigate('/missions')}>
              <span className={styles.shim} />
              Back to missions
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sqs = sv3.computedSqs ?? 0;
  const sqsComp = sv3.sqsComponents;

  const blocksDone = sv3.blocks.filter((block) => block.done).length;
  const baseXp = sv3.xpEarned;
  const completionRatio = state.completionRatio ?? (sv3.totalBlocks > 0 ? blocksDone / sv3.totalBlocks : 0);
  const completionAdjustedXp = Math.round(baseXp * completionRatio);
  const awardedXp = state.awardedXp ?? completionAdjustedXp;
  const completionDelta = completionAdjustedXp - baseXp;
  const skillBonusXp = awardedXp - completionAdjustedXp;
  const tierLabel = TIER_LABELS[sv3.tier] ?? sv3.tier;

  const prog = readProgression();
  const adaptation = readAdaptationProfile();

  const diffFeedback = sv3.difficultyFeedback;
  const justRightPct = diffFeedback.length > 0
    ? Math.round((diffFeedback.filter((value) => value === 'just-right').length / diffFeedback.length) * 100)
    : 0;
  const [rpeSelection, setRpeSelection] = useState(() => deriveInitialRpe(diffFeedback, sqs));
  const diffLabel = justRightPct >= 70
    ? 'Accurate'
    : justRightPct >= 40
      ? 'Mixed'
      : diffFeedback.length === 0
        ? 'No feedback'
        : 'Needs tuning';
  const diffColor = justRightPct >= 70
    ? '#00ff88'
    : justRightPct >= 40
      ? '#ffc040'
      : diffFeedback.length === 0
        ? 'var(--color-text-muted)'
        : '#ff7a20';

  const formPct = sqsComp ? Math.round((sqsComp.formScore / 14) * 100) : 100;
  const formLabel = formPct >= 90 ? 'Consistent' : formPct >= 60 ? 'Some breaks' : 'Form issues';
  const formColor = formPct >= 90 ? '#00ff88' : formPct >= 60 ? '#ffc040' : '#ff7a20';

  const restRatio = sqsComp?.restComplianceRatio ?? 1;
  const restLabel = restRatio >= 0.9 ? 'On target' : restRatio >= 0.6 ? 'Slightly short' : 'Significantly short';
  const restColor = restRatio >= 0.9 ? '#00ff88' : restRatio >= 0.6 ? '#ffc040' : '#ff7a20';

  const pauseCapped = sqsComp?.pauseCapped ?? false;
  const emphasis = deriveSessionStatEmphasis(sv3.workoutType, activeFocusTarget);
  const statDeltas = computeSessionStatDeltas(sv3.workoutType, blocksDone, sv3.totalBlocks, activeFocusTarget);
  const statDisplayBase = [
    { key: 'strength', name: 'Strength', color: '#00b8ff', currentVal: prog.stats.strength },
    { key: 'stamina', name: 'Stamina', color: '#00ff88', currentVal: prog.stats.stamina },
    { key: 'speed', name: 'Speed', color: '#3a9aff', currentVal: prog.stats.speed },
    { key: 'discipline', name: 'Discipline', color: '#ffc040', currentVal: prog.stats.discipline },
  ] satisfies Array<{ key: keyof StatBlock; name: string; color: string; currentVal: number }>;
  const statDisplay = statDisplayBase.filter((stat) => statDeltas[stat.key] > 0);

  const missionComplete = completionRatio >= 1;
  const missionProgressAfter = missionComplete ? 1 : Math.round(completionRatio * 100) / 100;

  const hardRatio = diffFeedback.length > 0 ? diffFeedback.filter((value) => value === 'too-hard').length / diffFeedback.length : 0;
  const easyRatio = diffFeedback.length > 0 ? diffFeedback.filter((value) => value === 'too-easy').length / diffFeedback.length : 0;
  const adaptNote = adaptation.nextSessionTuning.intensityNote;

  const nextRec = hardRatio > 0.5
    ? `High difficulty feedback (${Math.round(hardRatio * 100)}% too-hard). The system has reduced next session intensity. ${adaptNote}`
    : easyRatio > 0.5
      ? `Consistent "too easy" feedback (${Math.round(easyRatio * 100)}%). Volume will increase on your next session. ${adaptNote}`
      : sqs >= 75
        ? `Strong output at ${tierLabel} - SQS ${sqs}. ${adaptNote || 'Intensity maintained. Consider progressive overload on primary lifts.'}`
        : `Partial session logged. The system will keep next prescription at ${tierLabel} intensity. ${adaptNote}`;

  return (
    <div className={styles.screen}>
      <div className={styles.bg} />
      <ScanLines />
      <CornerBrackets />

      <div className={styles.scrollContent}>
        <div className={styles.pd}>
          <p className={styles.sysTag}>// Session complete</p>
          <h1 className={styles.title}>{WORKOUT_LABEL[sv3.workoutType] ?? sv3.missionTitle}</h1>

          <div className={styles.sqsCard}>
            <div className={styles.sqsAccent} />
            <div className={styles.sqsContent}>
              <div className={styles.sqsLeft}>
                <p className={styles.sqsLabel}>Session quality score</p>
                <p className={styles.sqsScore}>{sqs}</p>
                <p className={styles.sqsGrade}>{sqsGrade(sqs)}</p>
                {pauseCapped && (
                  <p style={{ fontSize: 9, color: '#ff7a20', fontFamily: 'var(--font-mono)', letterSpacing: '0.07em', marginTop: 2 }}>
                    SQS CAPPED - PAUSE &gt; 15 MIN
                  </p>
                )}
              </div>
              <div className={styles.sqsRight}>
                <p className={styles.sqsStat} style={{ color: 'var(--color-text-muted)' }}>
                  Blocks: {blocksDone}/{sv3.totalBlocks}
                </p>
                <p className={styles.sqsStat} style={{ color: diffColor }}>
                  Difficulty: {diffLabel}
                </p>
                <p className={styles.sqsStat} style={{ color: formColor }}>
                  Form: {formLabel}
                </p>
                <p className={styles.sqsStat} style={{ color: restColor }}>
                  Rest: {restLabel}
                </p>
              </div>
            </div>
            <div className={styles.sqsTrack}>
              <div className={styles.sqsFill} style={{ width: `${sqs}%` }}>
                <span className={styles.shim} />
              </div>
            </div>
          </div>

          {activeFocusTarget && (
            <div style={{ marginBottom: 12 }}>
              <FocusBadge
                focus={activeFocusTarget.label}
                archetype={activeFocusTarget.archetype}
                color="#00b8ff"
              />
            </div>
          )}

          {pauseCapped && (
            <div className={styles.capCard}>
              <div className={styles.capCardTop}>
                <div>
                  <p className={styles.capLabel}>Pause enforcement</p>
                  <p className={styles.capScore}>Capped at 60</p>
                </div>
                <span className={styles.capBadge}>15m+</span>
              </div>
              <p className={styles.capBody}>
                Total pause time exceeded the v5 session cap. The run still counts, but the quality score cannot climb past 60.
              </p>
              <div className={styles.capBreakdown}>
                <div className={styles.capRow}>
                  <span>System response</span>
                  <span>SQS ceiling applied</span>
                </div>
                <div className={styles.capRow}>
                  <span>Recommendation</span>
                  <span>Keep breaks shorter next session</span>
                </div>
              </div>
            </div>
          )}

          <div className={styles.xpCard}>
            <p className={styles.xpBig}>+{awardedXp}</p>
            <div className={styles.xpRow}>
              <span className={styles.xpRowLabel}>Completed set XP</span>
              <span className={styles.xpRowVal} style={{ color: 'var(--color-text-secondary)' }}>+{baseXp}</span>
            </div>
            {!missionComplete && (
              <div className={styles.xpRow}>
                <span className={styles.xpRowLabel}>Incomplete session adjustment</span>
                <span className={styles.xpRowVal} style={{ color: '#ff7a20' }}>{completionDelta}</span>
              </div>
            )}
            {skillBonusXp > 0 && (
              <div className={styles.xpRow}>
                <span className={styles.xpRowLabel}>Skill XP bonus</span>
                <span className={styles.xpRowVal} style={{ color: '#ffc040' }}>+{skillBonusXp}</span>
              </div>
            )}
            <div className={styles.xpDivider} />
            <div className={styles.xpTotalRow}>
              <span className={styles.xpTotalLabel}>Applied to progression</span>
              <span className={styles.xpTotalVal}>+{awardedXp}</span>
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
            <HRMonitor bpm={128} />
          </div>

          <div className={styles.section}>
            <p className={styles.sectionLabel}>Stat gains this session</p>
            {statDisplay.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                Complete more blocks next session to earn stat gains.
              </p>
            ) : (
              statDisplay.map((stat) => (
                <div key={stat.key} className={styles.statRow}>
                  <span className={styles.statName} style={{ color: stat.color }}>
                    {stat.name}
                  </span>
                  <div className={styles.statBar}>
                    <div
                      className={styles.statBarFill}
                      style={{ width: `${Math.min(100, stat.currentVal)}%`, background: stat.color, opacity: 0.3 }}
                    />
                    <div
                      className={styles.statBarFill}
                      style={{ width: `${Math.min(100, statDeltas[stat.key] * 20)}%`, background: stat.color }}
                    />
                  </div>
                  <span className={styles.statChange} style={{ color: '#00ff88' }}>
                    +{statDeltas[stat.key]} {'->'} {stat.currentVal}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className={styles.section}>
            <p className={styles.sectionLabel}>Session emphasis</p>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
              {WORKOUT_LABEL[sv3.workoutType] ?? sv3.workoutType} - {blocksDone} of {sv3.totalBlocks} blocks completed.
              {' '}Primary stat targeted: <span style={{ color: statDisplay[0]?.color ?? '#00b8ff' }}>{STAT_LABELS[emphasis.primary]}</span>.
              {activeFocusTarget && !activeFocusTarget.isBalanced && (
                <> Focus bias {activeFocusTarget.label} routed this session toward {STAT_LABELS[emphasis.primary]} without increasing the gain rate.</>
              )}
            </p>
          </div>

          <div className={styles.rpeCard}>
            <p className={styles.rpeLabel}>How did that feel overall?</p>
            <div className={styles.rpeRow}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.rpeOption} ${rpeSelection === value ? styles.rpeOptionActive : ''}`}
                  onClick={() => setRpeSelection(value)}
                >
                  <span className={styles.rpeValue}>{value}</span>
                  <span className={styles.rpeText}>{rpeDescriptor(value)}</span>
                </button>
              ))}
            </div>
            <p className={styles.rpeNote}>{rpeSelection} selected - {rpeNote(rpeSelection)}</p>
          </div>

          <div className={styles.missionCard}>
            <p className={styles.sectionLabel}>Mission update</p>
            <div className={styles.missionRow}>
              <span className={styles.missionName}>{sv3.missionTitle}</span>
              <span className={styles.missionStatus} style={{ color: missionComplete ? '#00ff88' : '#00b8ff' }}>
                {missionComplete ? 'Complete' : `${blocksDone}/${sv3.totalBlocks}`}
              </span>
            </div>
            <div className={styles.missionTrack}>
              <div
                className={styles.missionFill}
                style={{
                  width: `${missionProgressAfter * 100}%`,
                  background: missionComplete ? '#00ff88' : '#00b8ff',
                }}
              />
            </div>
            <p className={styles.missionNote} style={{ color: missionComplete ? '#00ff88' : '#00b8ff' }}>
              {missionComplete
                ? 'Mission complete - XP reward incoming'
                : `${sv3.totalBlocks - blocksDone} block${sv3.totalBlocks - blocksDone !== 1 ? 's' : ''} remaining to complete`}
            </p>
          </div>

          <div className={styles.recCard}>
            <p className={styles.recLabel}>System recommendation</p>
            <p className={styles.recText}>{nextRec}</p>
          </div>

          <div style={{ display: 'flex', gap: 12, flexDirection: 'column' }}>
            <button className={styles.ctaBtn} onClick={() => navigate('/profile', { replace: true })}>
              <span className={styles.shim} />
              Return to profile
            </button>
            <button
              onClick={() => navigate('/missions')}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--color-text-secondary)',
                fontSize: 12,
                cursor: 'pointer',
                padding: '4px 0',
              }}
            >
              View missions {'->'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
