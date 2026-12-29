import { durationSeconds, intervalLabel } from '../../lib/workoutTarget';
import { isSupabaseConfigured } from '../../lib/supabase';
import { registerTraining } from '../../services/supabaseSessionCompletion';
import type { SessionV3State } from '../../stores/useSessionStore';
import { workoutSwaps } from '../../services/workoutSwaps';
import { Popup } from '../../components/Popup/Popup';
import controls from '../../components/Popup/Controls.module.css';
import { ArrowLeftRight, ChevronRight, ClipboardCheck, Minus, Plus, Timer } from 'lucide-react';
import { filterTraining, hasMainWork } from '../../services/trainingRestrictions';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { services } from '../../services';
import { sessionMinutes } from '../../lib/plan';
import { isWorkoutSaved } from '../../services/checkpoint';
import { pauseSeconds, useSessionStore } from '../../stores/useSessionStore';
import { useAuthStore } from '../../stores/useAuthStore';
import type { SessionTemplate, SessionBlock } from '../../domain/types';
import { TIER_LABELS } from '../../lib/formulas';
import { deriveRepTiming, shouldShowRepTimingByDefault } from '../../lib/repTiming';
import { HRMonitor, WeightLogModal, FocusBadge, ExercisePreview, ExercisePostureCard } from '../../components';
import {
  readFatigue, readAdaptationProfile, getLastWeightForExercise,
  readTrustBadge, getSafeSubstituteForRestrictions, readActiveRestrictions, appendSessionLocation,
} from '../../services/sessionPersistence';
import { activeSensorRepository } from '../../services/sensorRepository';
import { requestSessionLocation } from '../../services/locationService';
import { WorkoutSave } from './WorkoutSave';
import { lookupExerciseMedia } from '../../lib/exerciseMedia';
import styles from './ActiveSessionScreen.module.css';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function formatRestTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function parseTargetRange(targetReps: number | string): string {
  return typeof targetReps === 'number' ? `${targetReps} reps` : String(targetReps);
}

function lastLoad(block:{exerciseName:string;setWeights?:(number|null)[]}) {
  const weights=block.setWeights??[];
  for(let i=weights.length-1;i>=0;i--){
    const weightKg=weights[i];
    if(weightKg!=null)return {weightKg,setCount:i+1};
  }
  return getLastWeightForExercise(block.exerciseName);
}

function isWeightedExercise(exerciseName: string): boolean {
  return /dumbbell|barbell|band|goblet|thruster|press|row|deadlift/i.test(exerciseName);
}

const WORKOUT_LABEL: Record<string, string> = {
  'upper-body': 'Upper body strength',
  'lower-body': 'Lower body strength',
  'full-body': 'Full body',
  'core-stability': 'Core stability',
  'cardio-endurance': 'Cardio endurance',
  'mobility-recovery': 'Mobility & recovery',
};

const MAIN_BLOCK_LABELS = ['Primary', 'Secondary', 'Accessory', 'Finisher', 'Extra', 'Peak'];

function isWarmCoolBlock(block?: SessionBlock): boolean {
  return block?.phase === 'warm-up' || block?.phase === 'cool-down';
}

function getBlockLabel(blocks: SessionBlock[], index: number): string {
  const block = blocks[index];
  if (!block) return `Block ${index + 1}`;
  if (block.phase === 'warm-up') return 'Warm-up';
  if (block.phase === 'cool-down') return 'Cool-down';

  const mainIndex = blocks
    .slice(0, index + 1)
    .filter((entry) => entry.phase !== 'warm-up' && entry.phase !== 'cool-down').length - 1;

  return MAIN_BLOCK_LABELS[mainIndex] ?? `Block ${index + 1}`;
}

const FATIGUE_XP_MULTIPLIERS: Record<string, number> = {
  Fresh: 1.0, Active: 1.0, Strained: 0.75, Overloaded: 0.5,
};
const FATIGUE_STATE_COLORS: Record<string, string> = {
  Fresh: '#00ff88', Active: '#ffc040', Strained: '#ff7a20', Overloaded: '#ff3a5c',
};

interface LocationState {
  reviewed?: boolean;
  template?: SessionTemplate;
}

function ConfirmTraining({session,userId}:{session:SessionV3State;userId:string|null}) {
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const navigate=useNavigate();
  useEffect(()=>{
    let live=true;
    async function confirm(){
      if(isSupabaseConfigured()){
        if(!userId)throw new Error('Sign in to start this workout.');
        await registerTraining(userId,session);
      }
      const store=useSessionStore.getState();
      if(live && store.sessionV3?.startTime===session.startTime && store.sessionV3.phase==='pre-session'){
        store.setPhase('block-active');
      }
    }
    void confirm().catch(reason=>{
      if(live)setError(reason instanceof Error?reason.message:'Connect to register this workout.');
    });
    return ()=>{live=false;};
  },[session,userId,retry]);
  return <div className={styles.screen}><div className={styles.centerContent} style={{gap:16}}>
    <h2 role="status">{error?'Couldn’t start workout':'Checking training targets…'}</h2>
    {error && <p role="alert">{error}</p>}
    {error && <button className={styles.primaryBtn} onClick={()=>{setError('');setRetry(n=>n+1);}}>Retry</button>}
    <button className={styles.ghostBtn} onClick={()=>{
      useSessionStore.getState().endSession();
      navigate('/missions',{replace:true});
    }}>Back to training</button>
  </div></div>;
}

export function ActiveSessionScreen() {
  const sessionMotionRepCountingEnabled = false;
  const { missionId } = useParams<{ missionId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);
  const locState = (location.state as LocationState) ?? {};

  const sv3 = useSessionStore(s => s.sessionV3);
  const activeBlock=sv3?.blocks[sv3.currentBlockIndex];
  const blocked=activeBlock && activeBlock.completedSets<activeBlock.targetSets &&
    ['block-active','paused','resting'].includes(sv3.phase) &&
    getSafeSubstituteForRestrictions(activeBlock.exerciseName,readActiveRestrictions()).restricted;
  const startSessionV3 = useSessionStore(s => s.startSessionV3);
  const setPhase = useSessionStore(s => s.setPhase);
  const setTimerRunning = useSessionStore(s=>s.setTimerRunning);
  const finishTimedSet = useSessionStore(s=>s.finishTimedSet);
  const completeSet = useSessionStore(s => s.completeSet);
  const completePartialSet = useSessionStore(s => s.completePartialSet);
  const setDifficultyFeedback = useSessionStore(s => s.setDifficultyFeedback);
  const tickWorkout = useSessionStore(s => s.tickWorkout);
  const skipRest = useSessionStore(s => s.skipRest);
  const advanceBlock = useSessionStore(s => s.advanceBlock);
  const pauseSession = useSessionStore(s => s.pauseSession);
  const resumeSession = useSessionStore(s => s.resumeSession);
  const openSwapAlternatives = useSessionStore(s => s.openSwapAlternatives);
  const confirmSwap = useSessionStore(s => s.confirmSwap);
  const cancelSwap = useSessionStore(s => s.cancelSwap);
  const dismissWeightLog = useSessionStore(s => s.dismissWeightLog);
  const endSession = useSessionStore(s => s.endSession);

  const [diffSelection, setDiffSelection] = useState<'too-easy'|'too-hard'|'just-right'|null>(null);
  const [missionProgress, setMissionProgress] = useState<number>(0);
  const [missionSessionsRemaining, setMissionSessionsRemaining] = useState<number | null>(null);
  const [fatigueLabel] = useState(() => {
    const { value } = readFatigue();
    return value <= 25 ? 'Fresh' : value <= 50 ? 'Active' : value <= 75 ? 'Strained' : 'Overloaded';
  });
  const [adaptationNote] = useState(() => readAdaptationProfile().nextSessionTuning.intensityNote);
  // A new selection may reuse the same mission ID as a different custom workout.
  const [conflict, setConflict] = useState(() => Boolean(locState.template && sv3 && sv3.phase !== 'pre-session'));
  const choosingSession = Boolean(missionId && sv3 && (conflict || sv3.missionId !== missionId));
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pauseNow, setPauseNow] = useState(Date.now);
  useEffect(() => {
    if (!sv3?.isPaused) return;
    const timer = setInterval(() => setPauseNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sv3?.isPaused]);
  const prepared = useMemo(() => {
    const template = locState.template;
    const {blocks,warnings}=filterTraining(template?.blocks ?? [],readActiveRestrictions());
    return { warnings, template:template && hasMainWork(blocks)?{...template,blocks}:undefined };
  }, [locState.template]);
  const [requestedStart,requestStart]=useState('');
  const substitutionWarnings = prepared.warnings;
  const [partialSetOpen, setPartialSetOpen] = useState(false);
  const [partialSetReps, setPartialSetReps] = useState(1);
  // Pause warning: track which threshold has been acknowledged so we don't re-show it
  const [pauseWarnDismissed, setPauseWarnDismissed] = useState<'none' | 'warned' | 'capped'>('none');
  const [motionRepCount, setMotionRepCount] = useState(0);
  const [paceChoice, setPaceChoice] = useState<{ key: string; enabled: boolean }>();
  const [heartRate, setHeartRate] = useState<number>();
  useEffect(() => {
    if (!sv3?.startTime || !readTrustBadge().smartwatchConnected) return;
    const started = Date.parse(sv3.startTime);
    let cancelled = false;
    async function refresh() {
      const reading = await activeSensorRepository.getLatestHeartRate().catch(() => null);
      if (cancelled) return;
      const timestamp = Date.parse(reading?.recordedAt ?? '');
      const now = Date.now();
      setHeartRate(reading && timestamp >= started && timestamp <= now && now - timestamp <= 60000
        && Number.isFinite(reading.bpm) && reading.bpm > 0 ? reading.bpm : undefined);
    }
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [sv3?.startTime]);
  const lastPeakRef = useRef<number>(0);
  const MOTION_THRESHOLD = 12;
  const MOTION_DEBOUNCE = 350;
  const sessionLocationCapturedRef = useRef('');

  // Initialize session from template passed via location state, applying injury substitutions
  useEffect(() => {
    if (conflict || !missionId || !locState.template) return;
    // Only a new selection or explicit discard should initialize a workout.
    // Clearing a completed session must never restart the old template.
    const current = useSessionStore.getState().sessionV3;
    if (current && current.phase !== 'pre-session') return;
    if (!prepared.template) {
      if (current) endSession();
      return;
    }
    if (current?.templateBlocks === prepared.template.blocks) return;
    startSessionV3(missionId, prepared.template);
    if (locState.reviewed && !prepared.warnings.length) requestStart(useSessionStore.getState().sessionV3!.startTime);
  }, [conflict, prepared, missionId, startSessionV3, endSession, locState.template, locState.reviewed]);

  // Load current mission progress and sessions remaining for the pre-session overview
  useEffect(() => {
    const id = missionId ?? sv3?.missionId;
    if (!id) return;
    services.missions.getMissionDetail(id).then(m => {
      setMissionProgress(m.progress);
      const done = Math.floor(m.progress * (m.requirements.length || 1) + 0.0001);
      const remaining = Math.max(0, m.requirements.length - done);
      setMissionSessionsRemaining(remaining);
    }).catch(() => { /* first session has no mission record */ });
  }, [missionId, sv3?.missionId]);

  // One foreground clock keeps timed work and rest within elapsed time.
  useEffect(() => {
    if (choosingSession || blocked || (sv3?.phase !== 'block-active' && sv3?.phase !== 'resting')) return;
    const start = sv3.startTime;
    const stop = () => {
      const current = useSessionStore.getState().sessionV3;
      if (current?.startTime === start && current.timerRunning) setTimerRunning(false);
    };
    const timer = setInterval(() => {
      if (document.hidden) return stop();
      const current = useSessionStore.getState().sessionV3;
      if (current?.startTime === start && current.phase === sv3.phase &&
          current.currentBlockIndex === sv3.currentBlockIndex) tickWorkout();
    }, 1000);
    document.addEventListener('visibilitychange', stop);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', stop);
      if (sv3.timerRunning) stop();
    };
  }, [sv3?.phase, sv3?.startTime, sv3?.currentBlockIndex, sv3?.timerRunning, blocked, choosingSession, tickWorkout, setTimerRunning]);

  // When rest hits 0, go back to block-active
  useEffect(() => {
    const restBlock = sv3?.blocks[sv3.currentBlockIndex];
    if (
      sv3?.phase === 'resting'
      && !sv3.weightLogPending && sv3.restSecondsRemaining <= 0
      && restBlock
      && restBlock.completedSets < restBlock.targetSets
    ) {
      skipRest();
    }
  }, [skipRest, sv3]);

  const currentBlock = sv3?.blocks[sv3.currentBlockIndex];
  const currentTemplateBlock = sv3?.templateBlocks[sv3.currentBlockIndex];
  const totalBlocks = sv3?.totalBlocks ?? 0;
  const elapsed = sv3?.elapsedSeconds ?? 0;
  const progressPct = totalBlocks > 0 && sv3 ? (sv3.currentBlockIndex / totalBlocks) * 100 : 0;
  const activeFocusTarget = sv3?.focusTarget ?? null;

  const paceKey = `${sv3?.currentBlockIndex}-${currentBlock?.exerciseName}`;
  const guidedPaceOn = paceChoice?.key === paceKey ? paceChoice.enabled :
    !!sv3 && !!currentBlock && deriveRepTiming(sv3.workoutType, sv3.tier, currentBlock.exerciseName).mode === 'effort-rhythm'
      && shouldShowRepTimingByDefault(sv3.tier, currentBlock.exerciseName, sv3.workoutType);

  useEffect(() => {
    if (sv3?.phase !== 'block-active' || choosingSession || blocked || document.hidden ||
        !readTrustBadge().gpsEnabled || sessionLocationCapturedRef.current === sv3.startTime) return;
    sessionLocationCapturedRef.current = sv3.startTime;
    void requestSessionLocation().then((locationSample) => {
      if (!locationSample || useAuthStore.getState().currentUser?.id!==currentUserId ||
        useSessionStore.getState().sessionV3?.startTime!==sv3.startTime) return;
      appendSessionLocation({
        ...locationSample,
        sessionId: `${sv3.missionId}-${sv3.startTime}`,
        recordedAt: new Date().toISOString(),
      });
    });
  }, [sv3,currentUserId,choosingSession,blocked]);

  useEffect(() => {
    if (!sessionMotionRepCountingEnabled) return;
    const shouldTrack =
      sv3?.phase === 'block-active' &&
      currentTemplateBlock?.trackingMethod === 'motion';

    if (!shouldTrack) return;

    setMotionRepCount(0);
    lastPeakRef.current = 0;

    function handleMotion(event: DeviceMotionEvent) {
      // Prefer pure dynamic acceleration (gravity removed) — gives near-zero baseline at rest,
      // making rep peaks much cleaner to detect. Fall back to accelerationIncludingGravity
      // on devices where acceleration is unavailable.
      const dynAcc = event.acceleration;
      const hasDynamic = dynAcc != null && (dynAcc.x !== null || dynAcc.y !== null || dynAcc.z !== null);
      const acc = hasDynamic ? dynAcc : event.accelerationIncludingGravity;
      if (!acc) return;

      const magnitude = Math.sqrt(
        (acc.x ?? 0) ** 2 + (acc.y ?? 0) ** 2 + (acc.z ?? 0) ** 2
      );
      // Dynamic (no gravity): at rest ≈ 0 → threshold 7 m/s²
      // With gravity included: at rest ≈ 9.8 → threshold 12 m/s²
      const threshold = hasDynamic ? 7 : MOTION_THRESHOLD;

      const now = Date.now();
      if (magnitude > threshold && now - lastPeakRef.current > MOTION_DEBOUNCE) {
        lastPeakRef.current = now;
        setMotionRepCount(prev => prev + 1);
      }
    }

    const DevMotion = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<PermissionState>;
    };
    if (typeof DevMotion?.requestPermission === 'function') {
      DevMotion.requestPermission()
        .then(result => {
          if (result === 'granted') {
            window.addEventListener('devicemotion', handleMotion);
          }
        })
        .catch(() => {});
    } else {
      window.addEventListener('devicemotion', handleMotion);
    }

    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [sessionMotionRepCountingEnabled, sv3?.phase, sv3?.currentBlockIndex, currentTemplateBlock?.trackingMethod]);

  // Auto-complete set when motion rep count hits the target
  useEffect(() => {
    if (!sessionMotionRepCountingEnabled) return;
    if (sv3?.phase !== 'block-active' || currentTemplateBlock?.trackingMethod !== 'motion') return;
    if (typeof currentBlock?.targetReps !== 'number') return;
    if (motionRepCount < currentBlock.targetReps) return;
    // Small delay so the user sees the green "target hit" state before auto-advancing
    const timer = setTimeout(() => {
      completeSet();
      setMotionRepCount(0);
    }, 800);
    return () => clearTimeout(timer);
  }, [sv3?.phase, sessionMotionRepCountingEnabled, motionRepCount, currentBlock?.targetReps, currentTemplateBlock?.trackingMethod, completeSet]);

  // A partial entry belongs to one set only.
  if (partialSetOpen && sv3?.phase !== 'block-active') setPartialSetOpen(false);

  const handleConfirmEnd = () => setPhase('summary');

  const handleSkipWeightLog = useCallback(() => {
    dismissWeightLog();
  }, [dismissWeightLog]);

  if (!sv3) {
    return (
      <div className={styles.screen}>
        <div className={styles.empty}>
          {prepared.template ? 'Preparing session...' : locState.template ? 'No main exercises match your restrictions. Choose another session.' : 'No active session.'}
          {!prepared.template && <button onClick={() => navigate('/missions', { replace: true })}>Back to missions</button>}
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Pre-Session Overview (Screen 1)
  // ──────────────────────────────────────
  if (sv3.phase==='summary') {
    return <WorkoutSave key={sv3.startTime} session={sv3} userId={currentUserId} heartRate={heartRate}/>;
  }
  if (choosingSession) {
    return <div className={styles.screen}><div className={styles.centerContent}>
      <h2>Training in progress</h2><p>{sv3.missionTitle}</p>
      <button className={styles.primaryBtn} onClick={()=>{
        setConflict(false);
        navigate('/session/'+sv3.missionId,{replace:true});
      }}>Resume session</button>
      <button className={styles.ghostBtn} onClick={()=>setDiscardOpen(true)}>Discard unfinished session</button>
      {discardOpen && <Popup title="Discard this workout?" onClose={()=>setDiscardOpen(false)}
        footer={<>
          <button className={controls.secondary} onClick={()=>setDiscardOpen(false)}>Keep workout</button>
          <button className={controls.primary} onClick={()=>{
            setDiscardOpen(false);
            setConflict(false);
            endSession();
            if (!prepared.template) navigate('/missions',{replace:true});
          }}>Confirm discard</button>
        </>}>
        <p className={controls.description}>This removes all logged sets from {sv3.missionTitle}. You won’t receive XP for this workout.</p>
      </Popup>}
    </div></div>;
  }
  if (blocked) {
    const last=sv3.currentBlockIndex+1===sv3.totalBlocks;
    return <div className={styles.screen}><div className={styles.centerContent} style={{gap:16}}>
      <h2>Movement restricted</h2>
      <p>{activeBlock.exerciseName} matches your current restrictions. Skipping keeps your logged sets and leaves this block incomplete.</p>
      <button className={styles.primaryBtn} onClick={()=>advanceBlock(sv3.currentBlockIndex)}>
        {last?'Skip and save partial workout':'Skip restricted block'}
      </button>
      <button className={styles.ghostBtn} onClick={()=>navigate('/fatigue/injury')}>Review restrictions</button>
      <button className={styles.ghostBtn} onClick={()=>navigate('/missions')}>Back to training</button>
    </div></div>;
  }
  if (sv3.phase === 'pre-session') {
    if(requestedStart===sv3.startTime)return <ConfirmTraining session={sv3} userId={currentUserId}/>;
    const tierLabel = TIER_LABELS[sv3.tier] ?? sv3.tier;
    const estMinutes = sessionMinutes(sv3.templateBlocks);
    const avgSets = Math.round(sv3.templateBlocks.reduce((sum, b) => sum + b.sets, 0) / sv3.totalBlocks);

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgPurple}`} />


        <div className={styles.scrollContent}>
          <div className={styles.pd}>
            <p className={styles.stag}>Workout preview</p>
            <p className={styles.dateLine}>
              {new Date().toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })} - {WORKOUT_LABEL[sv3.workoutType] ?? sv3.workoutType} - {tierLabel}
            </p>

            {/* Session header card */}
            <div className={styles.headerCard}>
              <div className={styles.headerAccent} />
              <div className={styles.headerTop}>
                <div>
                  <h2 className={styles.headerTitle}>{WORKOUT_LABEL[sv3.workoutType] ?? sv3.missionTitle}</h2>

                  {activeFocusTarget && (
                    <div style={{ marginTop: 6 }}>
                      <FocusBadge
                        focus={activeFocusTarget.label}
                        archetype={activeFocusTarget.archetype}
                        color={FATIGUE_STATE_COLORS['Fresh']}
                      />
                    </div>
                  )}
                </div>
                <div>
                  <p className={styles.headerEstLabel}>Est. time</p>
                  <p className={styles.headerEstVal}>{Math.round(estMinutes)} min</p>
                </div>
              </div>
              <div className={styles.headerStats}>
                <div className={styles.headerStatBox}>
                  <p className={styles.headerStatVal}>{totalBlocks}</p>
                  <p className={styles.headerStatLabel}>Blocks</p>
                </div>
                <div className={styles.headerStatBox}>
                  <p className={styles.headerStatVal}>{avgSets}</p>
                  <p className={styles.headerStatLabel}>Sets avg</p>
                </div>
                <div className={`${styles.headerStatBox} ${styles.headerStatGreen}`}
                  style={{ borderColor: FATIGUE_STATE_COLORS[fatigueLabel] ?? '#00ff88' }}>
                  <p className={styles.headerStatVal}
                    style={{ color: FATIGUE_STATE_COLORS[fatigueLabel] ?? '#00ff88' }}>
                    {fatigueLabel}
                  </p>
                  <p className={styles.headerStatLabel}>Fatigue</p>
                </div>
              </div>

              {/* XP efficiency badge */}
              {(() => {
                const mult = FATIGUE_XP_MULTIPLIERS[fatigueLabel] ?? 1.0;
                const baseXpEst = sv3.templateBlocks.reduce((xp,b)=>xp+((b.phase??'main')==='main'?b.sets*28:0),0);
                const projectedXp = Math.round(baseXpEst * mult);
                const multColor = mult >= 1.0 ? '#00ff88' : mult >= 0.75 ? '#ffc040' : '#ff7a20';
                return (
                  <div style={{
                    marginTop: 10, padding: '6px 10px',
                    background: `${multColor}10`, border: `0.5px solid ${multColor}30`,
                    borderRadius: 11, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <span style={{ fontSize: 12, color: multColor, fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>
                      XP EFFICIENCY - {fatigueLabel.toUpperCase()}
                    </span>
                    <span style={{ fontSize: 12, color: multColor }}>
                      ~+{projectedXp} XP ({mult}x)
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Block list */}
            <p className={styles.blockListHeader}>Session blocks</p>
            {sv3.templateBlocks.map((block, i) => {
              const isWarmCool = isWarmCoolBlock(block);
              const borderColor = isWarmCool ? '#00ff88' : i === 1 ? '#00b8ff' : '#0d2a46';
              const titleColor = isWarmCool ? '#5DCAA5' : '#7ec8e8';
              const descColor = isWarmCool ? '#9bded0' : '#b4c7e1';
              const numColor = i === 1 ? '#63cfff' : '#98b9db';
              const label = getBlockLabel(sv3.templateBlocks, i);

              return (
                <div key={i} className={styles.blockRow}>
                  <div className={styles.blockRowAccent} style={{ background: borderColor }} />
                  <ExercisePreview name={block.exerciseName} />
                  <div className={styles.blockRowText}>
                    <p className={styles.blockRowTitle} style={{ color: titleColor }}>
                      {label} - {block.exerciseName}
                    </p>
                    <p className={styles.blockRowDesc} style={{ color: descColor }}>
                      {block.sets} × {block.reps}{typeof block.reps==='number'?' reps':''}{block.sets>1 && ' · '+block.restSeconds+'s rest'}
                    </p>
                  </div>
                  <span className={styles.blockRowNum} style={{ color: numColor }}>B{i + 1}</span>
                </div>
              );
            })}

{/* Adaptation note (if adaptation is active) */}
            {adaptationNote ? (
              <div style={{
                marginBottom: 8, padding: '6px 10px',
                background: '#020509', border: '1px solid var(--color-b1)',
                borderRadius: 11,
              }}>
                <p style={{ fontSize: 12, color: '#7ec8e8', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 2 }}>SYSTEM ADAPTATION</p>
                <p style={{ fontSize: 12, color: 'var(--color-text-2)', lineHeight: 1.5 }}>{adaptationNote}</p>
              </div>
            ) : null}

            {/* Injury mode / restriction substitutions */}
            {substitutionWarnings.length > 0 && (
              <div style={{
                marginBottom: 8, padding: '8px 10px',
                background: '#1a0800', border: '0.5px solid #ff7a2040',
                borderRadius: 11,
              }}>
                <p style={{ fontSize: 12, color: '#ff7a20', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 6 }}>MOVEMENT FILTERS</p>
                {substitutionWarnings.map((w, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 4 }}>
                    <span style={{ fontSize: 7, color: '#ff7a20', marginTop: 4, flexShrink: 0 }}>◆</span>
                    <p style={{ fontSize: 12, color: '#8a4a2a', lineHeight: 1.5 }}>
                      <span style={{ color: 'var(--color-text-2)', textDecoration: 'line-through' }}>{w.original}</span>
                      {' -> '}
                      <span style={{ color: '#ffc040' }}>Omitted</span>
                      {' '}
                      <span style={{ color: 'var(--color-text-2)' }}>({w.reason})</span>
                    </p>
                  </div>
                ))}
              </div>
            )}

            {sv3.missionId!=='general-training' && <div className={styles.missionLink}>
              <div>
                <p className={styles.missionLinkLabel}>Counts toward</p>
                <p className={styles.missionLinkText}>{sv3.missionTitle}</p>
                {missionSessionsRemaining !== null && (
                  <p style={{ fontSize: 12, color: 'var(--color-text-2)', marginTop: 2 }}>
                    {missionSessionsRemaining > 0
                      ? `${missionSessionsRemaining} session${missionSessionsRemaining > 1 ? 's' : ''} remaining`
                      : 'Final session - mission complete after this'}
                  </p>
                )}
              </div>
              <span className={styles.missionLinkPct}>
                {Math.round(missionProgress * 100)}% {'->'}
              </span>
            </div>}

            <button className={styles.primaryBtn} onClick={() => requestStart(sv3.startTime)}>
              <span className={styles.shim} />
              Start session
            </button>
            <button className={styles.ghostBtn} onClick={() => { endSession(); navigate(-1); }}>
              Back to training
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Pause warning banner ────────────────────────────────────────────────────
  // Shown as a fixed overlay when cumulative pause exceeds 10 min (warn) or
  // 15 min (cap). Dismissed independently per threshold.
  const totalPauseSec = pauseSeconds(sv3, pauseNow);
  const pauseCapThreshold = 900;   // 15 min → SQS capped at 60
  const pauseWarnThreshold = 600;  // 10 min → approaching cap

  const pauseWarnVisible =
    (totalPauseSec > pauseCapThreshold && pauseWarnDismissed !== 'capped') ||
    (totalPauseSec >= pauseWarnThreshold && totalPauseSec <= pauseCapThreshold && pauseWarnDismissed === 'none');

  const isCapped = totalPauseSec > pauseCapThreshold;

  function renderPauseWarning() {
    if (!pauseWarnVisible) return null;
    const dismiss = () => setPauseWarnDismissed(isCapped ? 'capped' : 'warned');
    return (
      <Popup title={isCapped ? 'Pause limit reached' : 'Approaching pause limit'}
        icon={<Timer color="#ffc565" />} onClose={dismiss} closeLabel="Dismiss pause warning"
        footer={<button className={controls.primary} onClick={dismiss}>Got it</button>}>
        <p className={controls.description}>
          <strong>{Math.floor(totalPauseSec / 60)} min paused. </strong>
          {isCapped
            ? 'Your SQS is capped at 60 for this session. Completed main sets still count toward XP.'
            : 'After 15 minutes of total pause time, your session score (SQS) will be capped at 60.'}
        </p>
      </Popup>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Block Active (Screen 2)
  // ──────────────────────────────────────
  if (sv3.phase === 'block-active' && currentBlock) {
    const setNum = currentBlock.completedSets + 1;
    const targetSets = currentBlock.targetSets;
    const motionAccent = '#00b8ff';
    const blockLabel = getBlockLabel(sv3.templateBlocks, sv3.currentBlockIndex);
    const targetReps = typeof currentBlock.targetReps === 'number' ? currentBlock.targetReps : null;
    const timed = typeof currentBlock.targetReps==='string' ? currentBlock.targetReps : '';
    const seconds = sv3.timedSeconds ?? 0;
    const alternatives=()=>{
      const source=(sv3.prescribedBlocks??sv3.templateBlocks)[sv3.currentBlockIndex];
      const restrictions=readActiveRestrictions();
      const choices=workoutSwaps(source,sv3.equipment??[],restrictions);
      if(currentBlock.exerciseName!==source.exerciseName && !getSafeSubstituteForRestrictions(source.exerciseName,restrictions).restricted)choices.unshift(source);
      return choices.filter(choice=>choice.exerciseName!==currentBlock.exerciseName);
    };
    const showMotionCounter =
      sessionMotionRepCountingEnabled && currentTemplateBlock?.trackingMethod === 'motion';
    const targetHit = showMotionCounter && targetReps !== null && motionRepCount >= targetReps;
    const counterColor = targetHit ? '#00ff88' : motionAccent;
    const repTimingGuide = deriveRepTiming(sv3.workoutType, sv3.tier, currentBlock.exerciseName);
    const guidedPaceRequired = shouldShowRepTimingByDefault(
      sv3.tier,
      currentBlock.exerciseName,
      sv3.workoutType,
    );
    const showGuidedPaceCard = repTimingGuide.mode === 'effort-rhythm';
    const lastLoggedWeight = isWeightedExercise(currentBlock.exerciseName)
      ? lastLoad(currentBlock)
      : null;
    const canLogPartialSet = targetReps !== null && targetReps > 1;
    const suggestedPartialReps = targetReps === null
      ? 1
      : showMotionCounter && motionRepCount > 0
        ? Math.min(targetReps - 1, Math.max(1, motionRepCount))
        : Math.max(1, Math.min(targetReps - 1, Math.floor(targetReps * 0.6)));

    function openPartialSetSheet() {
      if (!canLogPartialSet) return;
      setPartialSetReps(suggestedPartialReps);
      setPartialSetOpen(true);
    }

    function adjustPartialSetReps(delta: number) {
      if (!canLogPartialSet || targetReps === null) return;
      setPartialSetReps((prev) => Math.max(1, Math.min(targetReps - 1, prev + delta)));
    }

    function applyPartialSet() {
      if (!canLogPartialSet) return;
      completePartialSet(partialSetReps);
      setMotionRepCount(0);
      setPartialSetOpen(false);
    }

    return (
      <>
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgPurple}`} />
        <div className={styles.hrMonitorOverlay}>
          <HRMonitor bpm={heartRate} compact />
        </div>

        <div className={styles.flexContent}>
          <div className={styles.blockPills}>
            {sv3.blocks.map((block, index) => {
              const pillStateClass =
                block.done
                  ? styles.blockPillDone
                  : index === sv3.currentBlockIndex
                    ? styles.blockPillActive
                    : styles.blockPillUpcoming;
              return (
                <div
                  key={`${block.exerciseName}-${index}`}
                  className={`${styles.blockPill} ${pillStateClass}`}
                />
              );
            })}
          </div>

          <div className={styles.exerciseOverview}>
            <ExercisePreview key={sv3.currentBlockIndex} name={currentBlock.exerciseName} />
            <div className={styles.blockActiveHeader}>
              <p className={styles.blockActiveLabel}>
                Block {sv3.currentBlockIndex + 1} of {totalBlocks} - {blockLabel}
              </p>
              <p className={styles.exerciseLabel}>{currentBlock.exerciseName}</p>
              <p className={styles.blockActiveSetMeta}>Set {setNum} of {targetSets}</p>
              {currentTemplateBlock?.notes && <p className={styles.blockActiveSetMeta}>{currentTemplateBlock.notes}</p>}
            </div>
          </div>

          <div className={styles.motionRepBlock}>
            {showMotionCounter && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <span className={styles.sensorDot} style={{ background: counterColor }} />
                <span className={styles.motionRepTarget}>Motion sensor active</span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span
                key={showMotionCounter ? motionRepCount : `${currentBlock.exerciseName}-${setNum}`}
                className={`${styles.motionRepNumber} ${showMotionCounter ? styles.repCountPop : ''}`}
                style={{ color: showMotionCounter ? counterColor : 'var(--color-text-0)' }}
              >
                {timed ? formatTime(Math.max(0,durationSeconds(timed)-seconds)) : showMotionCounter ? motionRepCount : targetReps}
              </span>
              {targetReps !== null && (
                <span className={styles.motionRepTarget}>
                  {showMotionCounter ? `/ ${targetReps}` : 'target reps'}
                </span>
              )}
            </div>

            <p
              className={styles.motionRepTarget}
              style={{
                marginTop: 6,
                color: targetHit ? '#00ff88' : 'var(--color-text-muted)',
              }}
            >
              {showMotionCounter
                ? targetHit
                  ? '// Target hit — completing set...'
                  : '// Tap "Set done" when finished'
                : timed ? intervalLabel(timed,seconds) || timed+' target' : parseTargetRange(currentBlock.targetReps)+' prescribed'}
            </p>
          </div>

          <div className={styles.setRow}>
            {Array.from({ length: targetSets }).map((_, index) => (
              <div
                key={index}
                className={`${styles.setBox} ${index < currentBlock.completedSets ? styles.setBoxDone : ''}`}
              >
                {index + 1}
              </div>
            ))}
          </div>

          {(showGuidedPaceCard || lastLoggedWeight) && (
            <div className={styles.exerciseCard}>
              {showGuidedPaceCard && (
                <div className={styles.exerciseCardTop}>
                  <div className={styles.exerciseCardHeaderText}>
                    <p className={styles.exerciseCardLabel}>
                      {guidedPaceRequired ? 'Guided pace' : 'Guided pace is optional for this tier'}
                    </p>
                    {guidedPaceOn && (
                      <p className={styles.exerciseCardPattern} aria-label="Guided rep cadence">
                        {repTimingGuide.pattern}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`${styles.paceToggle} ${guidedPaceOn ? styles.paceToggleActive : ''}`}
                    onClick={() => {
                      if (!guidedPaceRequired) {
                        setPaceChoice({ key: paceKey, enabled: !guidedPaceOn });
                      }
                    }}
                    disabled={guidedPaceRequired}
                  >
                    {guidedPaceOn ? 'ON' : 'OFF'}
                  </button>
                </div>
              )}

              {lastLoggedWeight && (
                <div className={styles.paceSummaryRow}>
                  <div className={styles.paceMetric}>
                    <span className={styles.paceMetricLabel}>Load</span>
                    <span className={styles.paceMetricValue}>{lastLoggedWeight.weightKg} kg</span>
                    <span className={styles.paceMetricValue}>last logged · set {lastLoggedWeight.setCount}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className={styles.actionBar}>
            {timed ? <button className={styles.setDoneBtn} disabled={!durationSeconds(timed)}
              onClick={()=>setTimerRunning(!sv3.timerRunning)}>
              {sv3.timerRunning?'Pause timer':seconds?'Resume timer':'Start timer'}
            </button> : <button className={styles.setDoneBtn} onClick={() => {
              completeSet();
              setMotionRepCount(0);
            }}>
              <span className={styles.shim} />
              Set done
            </button>}
            <div className={styles.secondaryRow}>
              {timed && seconds>0 && <button className={styles.secondaryBtn} onClick={finishTimedSet}>Log {seconds}s partial</button>}
              {canLogPartialSet && (
                <button className={`${styles.secondaryBtn} ${styles.secondaryBtnWarn}`} onClick={openPartialSetSheet}>
                  Can't finish set
                </button>
              )}
              {!currentBlock.completedSets && !seconds && !sv3.timerRunning &&
                <button className={styles.secondaryBtn} onClick={()=>openSwapAlternatives(alternatives())}>Swap exercise</button>}
              <button className={styles.secondaryBtn} onClick={pauseSession}>Pause</button>
            </div>
          </div>

          {partialSetOpen && canLogPartialSet && targetReps !== null && (
            <Popup title="Log partial set" icon={<ClipboardCheck />} onClose={() => setPartialSetOpen(false)}
              footer={<div className={controls.actions}>
                <button className={controls.secondary} onClick={() => setPartialSetOpen(false)}>Cancel</button>
                <button className={controls.primary} onClick={applyPartialSet}>Save partial set</button>
              </div>}>
              <p className={controls.description}>Your actual reps are saved. A partial set leaves this block incomplete for mission and clan credit.</p>
              <div className={controls.counter}>
                <button disabled={partialSetReps <= 1} onClick={() => adjustPartialSetReps(-1)} aria-label="Decrease completed reps">
                  <Minus size={22} />
                </button>
                <div aria-live="polite">
                  <strong>{partialSetReps}</strong>
                  <small>of {targetReps} reps</small>
                </div>
                <button disabled={partialSetReps >= targetReps - 1} onClick={() => adjustPartialSetReps(1)} aria-label="Increase completed reps">
                  <Plus size={22} />
                </button>
              </div>
              <div className={controls.presets}>
                {[...new Set([0.25, 0.5, 0.75].map(ratio =>
                  Math.max(1, Math.min(targetReps - 1, Math.round(targetReps * ratio)))
                ))].map(reps => (
                  <button key={reps} aria-pressed={reps === partialSetReps} onClick={() => setPartialSetReps(reps)}>
                    {reps} {reps === 1 ? 'rep' : 'reps'}
                  </button>
                ))}
              </div>
            </Popup>
          )}

          {sv3.swapAlternatives && (
            <Popup title="Choose alternative" icon={<ArrowLeftRight />} onClose={cancelSwap}
              footer={<button className={controls.secondary} onClick={cancelSwap}>Cancel</button>}>
              <div className={controls.choices}>
                {sv3.swapAlternatives.map((alt, idx) => (
                  <button key={idx} onClick={() => {
                    const choices=alternatives();
                    const choice=choices.find(b=>b.exerciseName===alt.exerciseName);
                    if(choice) confirmSwap(choice);
                    else openSwapAlternatives(choices);
                  }}>
                    <span className={styles.swapArt}><ExercisePostureCard media={lookupExerciseMedia(alt.exerciseName)} mini /></span>
                    <strong>{alt.exerciseName}</strong>
                    <span>{alt.sets} × {alt.reps}</span>
                    <ChevronRight size={18} />
                  </button>
                ))}
                {!sv3.swapAlternatives.length && <p className={controls.description}>No matching swaps for this exercise, equipment and restrictions.</p>}
              </div>
            </Popup>
          )}
        </div>
      </div>

      {renderPauseWarning()}
      </>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Rest Period (Screen 3)
  // ──────────────────────────────────────
  if (sv3.phase === 'resting' && currentBlock) {
    const setJustDone = currentBlock.completedSets;
    const totalSets = currentBlock.targetSets;
    const isBlockDone = setJustDone >= totalSets;
    const repsTarget = typeof currentBlock.targetReps === 'number' ? currentBlock.targetReps : durationSeconds(currentBlock.targetReps);
    const isWeighted = isWeightedExercise(currentBlock.exerciseName);
    const lastLoggedWeight = lastLoad(currentBlock);
    const loggedReps = sv3.lastSetRecordedReps ?? repsTarget;
    const loggedTarget = sv3.lastSetTargetReps ?? repsTarget;
    const partialSet = sv3.lastSetWasPartial ?? false;
    const lastSetXp = sv3.lastSetXpEarned ?? 28;

    return (
      <>
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgGreen}`} />


        <div className={styles.flexContent}>
          {/* Top bar */}
          <div className={styles.topBar}>
            <span className={`${styles.sysTag} ${styles.sysTagGreen}`}>Rest period</span>
            <span className={styles.topRight}>{formatTime(elapsed)}</span>
          </div>

          {/* Progress bar */}
          <div className={styles.sessionProgressTrack} style={{ background: '#06180c' }}>
            <div className={styles.sessionProgressFill} style={{ width: `${progressPct}%`, background: '#00ff88' }} />
          </div>

          {/* Set completed feedback */}
          <div className={styles.setFeedback}>
            <svg width="22" height="22" viewBox="0 0 22 22">
              <circle cx="11" cy="11" r="9" fill="none" stroke="#00ff88" strokeWidth="1.2"/>
              <path d="M7 11 L10 14 L15 8" fill="none" stroke="#00ff88" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <div className={styles.setFeedbackText}>
              <p className={styles.setFeedbackTitle}>
                Set {setJustDone} {partialSet ? 'logged' : 'complete'} \u2014 {loggedReps}/{loggedTarget} {typeof currentBlock.targetReps==='string'?'seconds':'reps'}
              </p>
              <p className={styles.setFeedbackSub}>
                {partialSet ? 'Partial effort recorded · No full set credit' : '+'+lastSetXp+' base XP'}
              </p>
            </div>
          </div>

          {/* Weight log prompt — rendered as modal overlay (see WeightLogModal below) */}

          {/* Rest timer */}
          <div className={styles.restTimerArea}>
            <p className={styles.restLabel}>Rest</p>
            <div className={styles.restTimer}>{formatRestTime(sv3.restSecondsRemaining)}</div>
            <p className={styles.restPrescribed}>{currentBlock.restTaken?.[currentBlock.completedSets-1] ?? 0} / {currentBlock.restSeconds}s prescribed rest</p>
          </div>

          {/* Next set preview */}
          {!isBlockDone && (
            <div className={styles.nextSetPreview}>
              <div className={styles.nextSetInfo}>
                <p className={styles.nextSetLabel}>Next up</p>
                <p className={styles.nextSetName}>Set {setJustDone + 1} of {totalSets} - {currentBlock.exerciseName}</p>
                <p className={styles.nextSetDetail}>Target: {parseTargetRange(currentBlock.targetReps)}{setJustDone + 1 === totalSets ? ' - Final set' : ''}</p>
              </div>
              {setJustDone + 1 === totalSets && <span className={styles.nextSetTag}>Last set</span>}
            </div>
          )}

          <div style={{ flex: 1 }} />

          <button className={styles.skipRestBtn} onClick={useSessionStore.getState().addRest}>Add 30 seconds</button>
          <button className={styles.skipRestBtn} onClick={skipRest}>
            Skip rest - start set now
          </button>
        </div>
      </div>

      {/* Weight log modal overlay — shown when a weighted set completes */}
      {isWeighted && sv3.weightLogPending && (
        <WeightLogModal
          key={currentBlock.exerciseName + '-' + currentBlock.completedSets}
          exerciseName={currentBlock.exerciseName}
          setNumber={currentBlock.completedSets}
          totalSets={currentBlock.targetSets}
          lastWeight={lastLoggedWeight}
          onSave={dismissWeightLog}
          onSkip={handleSkipWeightLog}
        />
      )}

      {renderPauseWarning()}
    </>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Block Complete (Screen 4)
  // ──────────────────────────────────────
  if (sv3.phase === 'block-complete') {
    const doneBlock = sv3.blocks[sv3.currentBlockIndex];
    const blockLabel = getBlockLabel(sv3.templateBlocks, sv3.currentBlockIndex);
    const totalReps = doneBlock ? doneBlock.completedReps : 0;
    const totalSets = doneBlock ? doneBlock.completedSets : 0;
    const weightedCompletion = doneBlock ? isWeightedExercise(doneBlock.exerciseName) : false;
    const lastLoggedWeight = doneBlock ? lastLoad(doneBlock) : null;
    const blockXp = sv3.blockXpEarned;

    const nextIdx = sv3.currentBlockIndex + 1;
    const nextBlock = nextIdx < totalBlocks ? sv3.templateBlocks[nextIdx] : null;
    const isLast = nextIdx >= totalBlocks;


    return (
      <>
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgPurple}`} />


        <div className={styles.centerContent}>
          <p className={`${styles.sysTag} ${styles.sysTagPurple}`} style={{ letterSpacing: '0.2em', marginBottom: 12 }}>{doneBlock.done?'Block complete':'Partial effort'}</p>

          {/* Hexagonal sigil */}
          <svg className={styles.sigil} viewBox="0 0 80 80">
            <polygon points="40,4 72,22 72,58 40,76 8,58 8,22" fill="#091828" stroke="#00b8ff" strokeWidth="1.5"/>
            <path d={doneBlock.done?"M28 40 L36 48 L54 30":"M28 40 H52"} fill="none" stroke="#7ec8e8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>

          <h2 className={styles.bcTitle}>{blockLabel} {doneBlock.done?'block done':'partially completed'}</h2>
          <p className={styles.bcSub}>{totalSets} sets · {typeof doneBlock.targetReps==='string' ? (doneBlock.completedSeconds??0)+' seconds' : totalReps+' total reps'}</p>

          {/* Block XP card */}
          <div className={styles.blockXpCard}>
            <div className={styles.blockXpAccent} />
            <p className={styles.blockXpLabel}>Base XP estimate</p>
            <p className={styles.blockXpVal}>+{blockXp}</p>
            <p className={styles.blockXpNote}>{doneBlock.done?'Final rewards are calculated when you save.':'Partial sets are recorded. This block won’t count as complete.'}</p>
          </div>

          {/* Next block preview */}
          {nextBlock && (
            <div className={styles.nextBlockCard}>
              <div>
                <p className={styles.nbLabel}>Up next</p>
                <p className={styles.nbTitle}>{getBlockLabel(sv3.templateBlocks, nextIdx)} - {nextBlock.exerciseName}</p>
                <p className={styles.nbDetail}>{nextBlock.sets} sets - {parseTargetRange(nextBlock.reps)}</p>
              </div>
              <span className={styles.nbTag}>Block {nextIdx + 1} {'->'}</span>
            </div>
          )}

          {sv3.templateBlocks[sv3.currentBlockIndex]?.phase==='main' && <div className={styles.diffCard}>
            <p className={styles.diffHeader}>How was this exercise?</p>
            <div className={styles.diffRow}>{(['too-easy','just-right','too-hard'] as const).map(fb=>
              <button key={fb} aria-pressed={diffSelection===fb} className={styles.diffBtn+' '+(diffSelection===fb?styles.diffBtnActive:'')}
                onClick={()=>setDiffSelection(fb)}>{fb==='too-easy'?'Too easy':fb==='just-right'?'Just right':'Too hard'}</button>)}</div>
          </div>}
          <button className={styles.primaryBtn} onClick={() => {
            if(diffSelection) setDifficultyFeedback(diffSelection);
            setDiffSelection(null);
            if (isLast) {
              handleConfirmEnd();
            } else {
              advanceBlock();
            }
          }}>
            <span className={styles.shim} />
            {isLast ? 'View summary' : 'Continue'}
          </button>
        </div>
      </div>

      {/* Weight log modal overlay — shown when the final set of a weighted block completes */}
      {weightedCompletion && sv3.weightLogPending && doneBlock && (
        <WeightLogModal
          key={doneBlock.exerciseName + '-' + doneBlock.completedSets}
          exerciseName={doneBlock.exerciseName}
          setNumber={doneBlock.completedSets}
          totalSets={doneBlock.completedSets}
          lastWeight={lastLoggedWeight}
          onSave={dismissWeightLog}
          onSkip={handleSkipWeightLog}
        />
      )}
      </>
    );
  }

  // ──────────────────────────────────────
  if (sv3.phase === 'paused') {
    const blocksDone = sv3.blocks.filter(b => b.done).length;
    const blockLabel = getBlockLabel(sv3.templateBlocks, sv3.currentBlockIndex);

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgDim}`} />


        <div className={styles.centerContent}>
          <p className={`${styles.sysTag} ${styles.sysTagMuted}`} style={{ letterSpacing: '0.2em', marginBottom: 12 }}>Session paused</p>
          <div className={styles.pausedTimer}>{formatTime(elapsed)}</div>
          <p className={styles.pausedLabel}>Timer paused</p>

          {activeFocusTarget && (
            <div style={{ marginBottom: 12 }}>
              <FocusBadge
                focus={activeFocusTarget.label}
                archetype={activeFocusTarget.archetype}
                color="#00b8ff"
              />
            </div>
          )}

          <div className={styles.pausedCard}>
            <p className={styles.pausedCardHeader}>Session state preserved</p>
            <div className={styles.pausedRow}>
              <span className={styles.pausedRowLabel}>Current block</span>
              <span className={styles.pausedRowVal}>{blockLabel}</span>
            </div>
            <div className={styles.pausedRow}>
              <span className={styles.pausedRowLabel}>Current set</span>
              <span className={styles.pausedRowVal}>{currentBlock ? `${currentBlock.completedSets + 1} of ${currentBlock.targetSets}` : '--'}</span>
            </div>
            <div className={styles.pausedRow}>
              <span className={styles.pausedRowLabel}>XP earned so far</span>
              <span className={styles.pausedRowVal} style={{ color: '#ffc040' }}>+{sv3.xpEarned}</span>
            </div>
            <div className={styles.pausedRow}>
              <span className={styles.pausedRowLabel}>Blocks remaining</span>
              <span className={styles.pausedRowVal}>{totalBlocks - blocksDone} of {totalBlocks}</span>
            </div>
            <div className={styles.pausedRow}>
              <span className={styles.pausedRowLabel}>Total pause time</span>
              <span className={styles.pausedRowVal} style={{
                color: totalPauseSec > pauseCapThreshold
                  ? '#ff7a20'
                  : totalPauseSec >= pauseWarnThreshold
                  ? '#ffc040'
                  : '#a7deff',
              }}>
                {Math.floor(totalPauseSec / 60)}m {totalPauseSec % 60}s
              </span>
            </div>
          </div>

          {/* Pause threshold warning inline note */}
          {totalPauseSec >= pauseWarnThreshold && (
            <p style={{
              fontSize: 12,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.07em',
              color: totalPauseSec > pauseCapThreshold ? '#ff7a20' : '#ffc040',
              textAlign: 'center',
              marginBottom: 8,
            }}>
              {totalPauseSec > pauseCapThreshold
                ? '// SQS capped at 60 — pause limit exceeded'
                : `// ${Math.floor((pauseCapThreshold - totalPauseSec) / 60)}m ${(pauseCapThreshold - totalPauseSec) % 60}s until SQS cap`}
            </p>
          )}

          <button className={styles.resumeBtn} onClick={resumeSession}>
            <span className={styles.shim} />
            Resume session
          </button>
          {currentUserId && (isWorkoutSaved(currentUserId,sv3)
            ? <button className={styles.ghostBtn} onClick={()=>navigate('/missions',{replace:true})}>Save &amp; leave</button>
            : <p role="alert">Couldn’t save on this device. Keep this session open to protect your progress.</p>)}
          <button className={styles.endEarlyBtn} onClick={() => setPhase('end-early')}>
            End session early
          </button>
          <p className={styles.pausedWarning}>
            Ending early saves measured effort and partial XP. Only completed main blocks build stats.
          </p>
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────
  // PHASE: End Early Confirmation (Screen 8)
  // ──────────────────────────────────────
    if (sv3.phase === 'end-early') {
      const blocksDone = sv3.blocks.filter(b => b.done).length;
      const blocksRemaining = totalBlocks - blocksDone;
      const completionRatio = totalBlocks > 0 ? blocksDone / totalBlocks : 0;
      const awardedXp = Math.round(sv3.xpEarned * completionRatio);

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgDanger}`} />


        <div className={styles.centerContent}>
          <p className={`${styles.sysTag} ${styles.sysTagDanger}`} style={{ letterSpacing: '0.2em', marginBottom: 12 }}>End session early</p>

          {/* Warning sigil */}
          <svg className={styles.warnSigil} viewBox="0 0 70 70">
            <polygon points="35,4 64,20 64,50 35,66 6,50 6,20" fill="#120600" stroke="#ff7a20" strokeWidth="1.5"/>
            <line x1="35" y1="22" x2="35" y2="40" stroke="#ff7a20" strokeWidth="2.5" strokeLinecap="round"/>
            <circle cx="35" cy="48" r="2.5" fill="#ff7a20"/>
          </svg>

          <h2 className={styles.eeTitle}>End session now?</h2>
          <p className={styles.eeQuote}>
            You’ll keep your logged sets and earned XP. Finish every block to extend your streak and earn mission credit.
          </p>

          {/* Keep vs Lose */}
          <div className={styles.keepLoseCard}>
              <div className={styles.keepCol}>
                <p className={styles.keepColHeader}>You keep</p>
                <p className={styles.keepItem}>+{awardedXp} base XP estimate</p>
                <p className={styles.keepItem}>{blocksDone} blocks logged</p>
                {!!sv3.timedSeconds && <p className={styles.keepItem}>{sv3.timedSeconds}s in this set</p>}
            </div>
            <div className={styles.loseCol}>
              <p className={styles.loseColHeader}>You lose</p>
              <p className={styles.loseItem}>{blocksRemaining} remaining blocks</p>
              <p className={styles.loseItem}>XP from unfinished work</p>
            </div>
          </div>

          <button className={styles.primaryBtn} onClick={resumeSession}>
            <span className={styles.shim} />
            Continue session
          </button>
          <button className={styles.confirmEndBtn} onClick={handleConfirmEnd}>
            Confirm end - log partial session
          </button>
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Summary redirect
  // ──────────────────────────────────────
  // Fallback
  return (
    <div className={styles.screen}>
      <div className={styles.empty}>Session state unknown.</div>
    </div>
  );
}
