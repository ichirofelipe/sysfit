import {readProgression} from '../../services/sessionPersistence';
import { ReceiptSync } from '../../components/ReceiptSync';
import { useAuthStore } from '../../stores/useAuthStore';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SessionV3State } from '../../stores/useSessionStore';
import { recordSessionEffort, type SessionReceipt } from '../../services/supabaseSessionCompletion';
import { TIER_LABELS } from '../../lib/formulas';
import { FocusBadge } from '../../components';
import styles from './SessionSummaryScreen.module.css';

interface LocationState {
  userId?: string;
  receipt?: SessionReceipt;
  heartRate?: number;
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
    case 2: return 'Your next plan may add reps or hold time.';
    case 3: return 'Next prescription will maintain current intensity.';
    case 4: return 'The system will protect recovery on the next session.';
    case 5: return 'Your next plan reduces main sets by one, down to a minimum of one, and lowers rep and hold targets.';
    default: return 'Next prescription will maintain current intensity.';
  }
}

export function SessionSummaryScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState) ?? {};
  const owner = useAuthStore(s => s.currentUser?.id);
  const sv3 = state.userId === owner ? state.summaryV3 : undefined;
  const activeFocusTarget = sv3?.focusTarget ?? null;

  const receipt = state.receipt;
  const [rpeSelection, setRpeSelection] = useState(() => deriveInitialRpe(sv3?.difficultyFeedback ?? [], sv3?.computedSqs ?? 0));
  const [ratingStatus, setRatingStatus] = useState<'idle' | 'preview' | 'saving' | 'saved' | 'error'>('idle');
  async function rate(effort: number) {
    if (ratingStatus === 'saving') return;
    setRpeSelection(effort);
    if (!receipt) { setRatingStatus('preview'); return; }
    setRatingStatus('saving');
    try {
      await recordSessionEffort(receipt.sessionRunId, effort);
      setRatingStatus('saved');
    } catch {
      setRatingStatus('error');
    }
  }

  if (!sv3) {
    return (
      <div className={styles.screen}>
        <div className={styles.bg} />

        <div className={styles.scrollContent}>
          <div className={styles.pd}>
            <p className={styles.sysTag}>Session complete</p>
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
  const baseXp = receipt?.baseXp ?? sv3.xpEarned;
  const measuredMain = sv3.blocks.some((b,i)=>(sv3.templateBlocks[i]?.phase??'main')==='main' &&
    (b.completedReps>0 || (b.completedSeconds??0)>0));
  const secondsLogged = sv3.blocks.reduce((sum,b)=>sum+(b.completedSeconds??0),0);
  const completionRatio = receipt?.completionRatio ?? state.completionRatio ?? (sv3.totalBlocks > 0 ? blocksDone / sv3.totalBlocks : 0);
  const completionAdjustedXp = Math.round(baseXp * completionRatio);
  const awardedXp = receipt?.awardedXp ?? state.awardedXp ?? completionAdjustedXp;
  const completionDelta = completionAdjustedXp - baseXp;
  const skillBonusXp = receipt?.skillXp ?? 0;
  const missionXp = receipt?.missionXp ?? 0;
  const fatiguePenalty = completionAdjustedXp + skillBonusXp + missionXp + (receipt?.gearXp??0) - awardedXp;
  const tierLabel = TIER_LABELS[sv3.tier] ?? sv3.tier;




  const diffFeedback = sv3.difficultyFeedback;
  const justRightPct = diffFeedback.length > 0
    ? Math.round((diffFeedback.filter((value) => value === 'just-right').length / diffFeedback.length) * 100)
    : 0;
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

  const restRatio = sqsComp?.restComplianceRatio ?? 1;
  const restLabel = restRatio >= 0.9 ? 'On target' : restRatio >= 0.6 ? 'Slightly short' : 'Significantly short';
  const restColor = restRatio >= 0.9 ? '#00ff88' : restRatio >= 0.6 ? '#ffc040' : '#ff7a20';

  const pauseCapped = sqsComp?.pauseCapped ?? false;
  const missionProgressAfter = receipt?.missionProgress ?? completionRatio;
  const missionComplete = missionProgressAfter >= 1;
  const missionNote = receipt?.weeklyRepeat ? 'Already counted today. Train on another day to advance this weekly goal.'
    : completionRatio < 1 && sv3.missionId==='daily-prescribed-session'
    ? 'Your best attempt counts today. Finish every block in one session to earn the daily reward.'
    : completionRatio < 1 && sv3.missionId.startsWith('weekly-')
      ? 'Effort saved. Only full sessions count toward the weekly goal.'
      : missionComplete ? 'Results saved' : 'Partial progress saved';

  const nextRec = !measuredMain ? 'Log a main set to adjust your training.' :
    completionRatio<1 && ratingStatus!=='saved' ? 'Stopped because it was difficult? Choose 4 or 5 to reduce the next workout.' :
    ratingStatus === 'saved'
    ? rpeNote(rpeSelection)
    : `Session tier · ${tierLabel}. Rate your effort to adjust the next workout.`;

  return (
    <div className={styles.screen}>
      <div className={styles.bg} />


      <div className={styles.scrollContent}>
        <div className={styles.pd}>
          <p className={styles.sysTag}>{blocksDone===sv3.totalBlocks?'Session complete':'Partial workout'}</p>
          <h1 className={styles.title}>{WORKOUT_LABEL[sv3.workoutType] ?? sv3.missionTitle}</h1>

          {receipt?.refreshPending && owner && <ReceiptSync userId={owner}/>}
          <div className={styles.sqsCard}>
            <div className={styles.sqsAccent} />
            <div className={styles.sqsContent}>
              <div className={styles.sqsLeft}>
                <p className={styles.sqsLabel}>Session quality score</p>
                <p className={styles.sqsScore}>{sqs}</p>
                <p className={styles.sqsGrade}>{sqsGrade(sqs)}</p>
                {pauseCapped && (
                  <p style={{ fontSize: 12, color: '#ff7a20', fontFamily: 'var(--font-mono)', letterSpacing: '0.07em', marginTop: 2 }}>
                    SQS CAPPED - PAUSE &gt; 15 MIN
                  </p>
                )}
              </div>
              <div className={styles.sqsRight}>
                <p className={styles.sqsStat} style={{ color: 'var(--color-text-muted)' }}>
                  Blocks: {blocksDone}/{sv3.totalBlocks}
                </p>
                {secondsLogged>0 && <p className={styles.sqsStat}>{secondsLogged}s timed work</p>}
                <p className={styles.sqsStat} style={{ color: diffColor }}>
                  Difficulty: {diffLabel}
                </p>
                <p className={styles.sqsStat} style={{ color: 'var(--color-text-muted)' }}>
                  Form not measured
                </p>
                <p className={styles.sqsStat} style={{ color: restColor }}>
                  {sqsComp?.restBudget === 0 ? 'No scheduled rest between sets' :
                    sqsComp?.restTaken == null ? 'Estimated rest · ' + restLabel :
                      `Rest ${sqsComp.restTaken}/${sqsComp.restBudget}s · ${restLabel}`}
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
            {completionRatio < 1 && (
              <div className={styles.xpRow}>
                <span className={styles.xpRowLabel}>Incomplete session adjustment</span>
                <span className={styles.xpRowVal} style={{ color: '#ff7a20' }}>{completionDelta}</span>
              </div>
            )}
            {fatiguePenalty > 0 && <div className={styles.xpRow}><span>Fatigue adjustment</span><span>−{fatiguePenalty}</span></div>}
            {missionXp > 0 && <div className={styles.xpRow}><span>Mission bonus</span><span>+{missionXp} XP</span></div>}
            {!!receipt?.awardedCoins && <div className={styles.xpRow} style={{ color: '#ffc040' }}><span>Gold earned</span><span>+{receipt.awardedCoins}</span></div>}
            {!!receipt?.gearXp && <div className={styles.xpRow}><span>Gear bonus</span><span>+{receipt.gearXp} XP</span></div>}
            {!!receipt?.gearGold && <div className={styles.xpRow}><span>Included in Gold earned</span><span>+{receipt.gearGold} from gear</span></div>}
            {skillBonusXp > 0 && (
              <div className={styles.xpRow}>
                <span className={styles.xpRowLabel}>Skill XP bonus</span>
                <span className={styles.xpRowVal} style={{ color: '#ffc040' }}>+{skillBonusXp} XP</span>
              </div>
            )}
            <div className={styles.xpDivider} />
            <div className={styles.xpTotalRow}>
              <span className={styles.xpTotalLabel}>Applied to progression</span>
              <span className={styles.xpTotalVal}>+{awardedXp}</span>
            </div>
          </div>

          {state.heartRate && <p className={styles.sectionLabel}>Last heart rate reading · {state.heartRate} BPM</p>}

          <div className={styles.section}>
            <p className={styles.sectionLabel}>{receipt?.trainingPaid?'Daily training reward earned':'Activity recorded'}</p>
            <p className={styles.rpeNote}>{receipt?.trainingPaid?'Choose your Dungeon buff or extra Gold in Training before midnight UTC+8.':'One complete qualifying session earns rewards per day. Additional sessions stay in your activity history.'}</p>
            <button className={styles.ctaBtn} onClick={()=>navigate('/missions')}>{receipt?.trainingPaid?'View training reward':'View training'}</button>
            <p className={styles.rpeNote}>Official assessments update your physical ratings.</p>
          </div>

          {measuredMain && <div className={styles.rpeCard}>
            <p className={styles.rpeLabel}>How did that feel overall?</p>
            <div className={styles.rpeRow}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.rpeOption} ${ratingStatus!=='idle' && rpeSelection === value ? styles.rpeOptionActive : ''}`}
                  disabled={ratingStatus === 'saving' || (completionRatio<1 && value<4)}
                  onClick={() => void rate(value)}
                >
                  <span className={styles.rpeValue}>{value}</span>
                  <span className={styles.rpeText}>{rpeDescriptor(value)}</span>
                </button>
              ))}
            </div>
            <p className={styles.rpeNote}>{ratingStatus!=='idle' && rpeSelection+' selected · '}{!receipt ? 'Preview only' : ratingStatus === 'error' ? 'Rating could not be saved. Tap to retry.' : ratingStatus === 'saving' ? 'Saving rating…' : ratingStatus === 'saved' ? `Saved · ${rpeNote(rpeSelection)}` : completionRatio<1 ? 'Only difficult ratings adjust an unfinished workout.' : 'Choose a rating to adjust your next prescription.'}</p>
          </div>}

          {receipt?.weeklyMission && <p className={styles.missionNote} style={{color:'var(--mint)'}}>
            Weekly {receipt.weeklyMission==='weekly-cardio-sessions'?'cardio':'strength'} progress · {receipt.weeklyUnits} / {receipt.weeklyMission==='weekly-cardio-sessions'?2:3}
          </p>}
          <div className={styles.missionCard}>
            {receipt?.loadPoints!=null && receipt.loadPoints>0 && <p className={styles.missionNote}>Workout load · {receipt.loadPoints} fatigue points before the meter cap</p>}
            <p className={styles.sectionLabel}>{receipt?.missionProgress == null ? 'Session progress' : 'Mission progress'}</p>
            <div className={styles.missionRow}>
              <span className={styles.missionName}>{sv3.missionTitle}</span>
              <span className={styles.missionStatus} style={{ color: missionComplete ? '#00ff88' : '#00b8ff' }}>
                {missionComplete ? 'Complete' : `${Math.round(missionProgressAfter * 100)}%`}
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
              {missionNote}
            </p>
          </div>

          <div className={styles.recCard}>
            <p className={styles.recLabel}>System recommendation</p>
            <p className={styles.recText}>{nextRec}</p>
          </div>

          {receipt && completionRatio>=1 && blocksDone===sv3.totalBlocks && readProgression().rank!=='E' &&
            <button className={styles.ctaBtn} onClick={()=>navigate('/feed',{state:{achievement:receipt.sessionRunId,draft:'Finished a '+(WORKOUT_LABEL[sv3.workoutType]??'training')+' session!'}})}>Post workout to Community</button>}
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
