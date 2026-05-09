import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { services } from '../../services';
import { useSessionStore, type SessionV3State } from '../../stores/useSessionStore';
import { useAuthStore } from '../../stores/useAuthStore';
import type { SessionTemplate, SessionBlock } from '../../domain/types';
import { TIER_LABELS, computeSQSv5Detailed } from '../../lib/formulas';
import { deriveRepTiming, shouldShowRepTimingByDefault } from '../../lib/repTiming';
import {
  ScanLines,
  CornerBrackets,
  HRMonitor,
  WeightLogModal,
  FocusBadge,
  ExercisePostureCard,
} from '../../components';
import {
  persistFeedback, applySessionFatigue, applySessionProgression,
  persistAdaptationProfile, readFatigue, readProgression, resetPauseTracking,
  readAdaptationProfile, readFeedback, logWeightForExercise, getLastWeightForExercise,
  readActiveRestrictions, getSafeSubstituteForRestrictions, appendSessionLocation,
  writeProgressionSnapshot, writeFatigueState, writeAdaptationProfileSnapshot, writeFeedbackState,
} from '../../services/sessionPersistence';
import { requestSessionLocation } from '../../services/locationService';
import { finalizeSupabaseSessionRun } from '../../services/supabaseSessionCompletion';
import {
  lookupExerciseMedia,
  lookupExercisePoseBackground,
  lookupExercisePosePreviewAsset,
} from '../../lib/exerciseMedia';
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

function finalizeSnapshotBlocks(state: SessionV3State): SessionV3State {
  const current = state.blocks[state.currentBlockIndex];
  if (!current || current.done || current.completedSets < current.targetSets) {
    return state;
  }

  const blocks = state.blocks.map((block, index) =>
    index === state.currentBlockIndex
      ? { ...block, done: true, completedSets: block.targetSets }
      : block,
  );

  return { ...state, blocks };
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
  Fresh: 1.25, Active: 1.0, Strained: 0.75, Overloaded: 0.5,
};
const FATIGUE_STATE_COLORS: Record<string, string> = {
  Fresh: '#00ff88', Active: '#ffc040', Strained: '#ff7a20', Overloaded: '#ff3a5c',
};

/** Generate 2–3 swap alternatives for a given exercise name within the same category. */
function getSwapAlternatives(exerciseName: string, sets: number, reps: number | string, restSeconds: number): SessionBlock[] {
  const catalog: Record<string, SessionBlock[]> = {
    // Upper body
    'Push-ups': [
      { exerciseName: 'Incline push-ups', sets, reps, restSeconds },
      { exerciseName: 'Knee push-ups', sets, reps, restSeconds },
    ],
    'Dumbbell bench press': [
      { exerciseName: 'Push-ups', sets, reps, restSeconds },
      { exerciseName: 'Floor press', sets, reps, restSeconds },
    ],
    'Pike push-ups': [
      { exerciseName: 'Push-ups', sets, reps, restSeconds },
      { exerciseName: 'Incline push-ups', sets, reps, restSeconds },
    ],
    'Overhead press': [
      { exerciseName: 'Pike push-ups', sets, reps, restSeconds },
      { exerciseName: 'Arnold press (lighter)', sets, reps, restSeconds },
    ],
    'Dumbbell rows': [
      { exerciseName: 'Superman holds', sets, reps: '30s', restSeconds },
      { exerciseName: 'Resistance band rows', sets, reps, restSeconds },
    ],
    'Tricep dips': [
      { exerciseName: 'Tricep push-downs (band)', sets, reps, restSeconds },
      { exerciseName: 'Diamond push-ups', sets, reps, restSeconds },
    ],
    'Chin-up negatives': [
      { exerciseName: 'Band-assisted rows', sets, reps, restSeconds },
      { exerciseName: 'Inverted rows', sets, reps, restSeconds },
    ],
    // Lower body
    'Bodyweight squats': [
      { exerciseName: 'Wall sit', sets, reps: '30s', restSeconds },
      { exerciseName: 'Step-ups', sets, reps, restSeconds },
    ],
    'Goblet squats': [
      { exerciseName: 'Bodyweight squats', sets, reps, restSeconds },
      { exerciseName: 'Split squats', sets, reps, restSeconds },
    ],
    'Romanian deadlifts': [
      { exerciseName: 'Good mornings (bodyweight)', sets, reps, restSeconds },
      { exerciseName: 'Single-leg deadlifts', sets, reps, restSeconds },
    ],
    'Single-leg deadlifts': [
      { exerciseName: 'Glute bridges', sets, reps, restSeconds },
      { exerciseName: 'Romanian deadlifts', sets, reps, restSeconds },
    ],
    'Reverse lunges': [
      { exerciseName: 'Step-ups', sets, reps, restSeconds },
      { exerciseName: 'Split squats', sets, reps, restSeconds },
    ],
    'Glute bridges': [
      { exerciseName: 'Hip thrusts (floor)', sets, reps, restSeconds },
      { exerciseName: 'Donkey kicks', sets, reps, restSeconds },
    ],
    'Calf raises': [
      { exerciseName: 'Seated calf raises', sets, reps, restSeconds },
      { exerciseName: 'Single-leg calf raises', sets, reps, restSeconds },
    ],
    // Core
    'Plank': [
      { exerciseName: 'Dead bug', sets, reps, restSeconds },
      { exerciseName: 'Bird dog', sets, reps, restSeconds },
    ],
    'Mountain climbers': [
      { exerciseName: 'High knees', sets, reps, restSeconds },
      { exerciseName: 'Jumping jacks', sets, reps, restSeconds },
    ],
    'Bicycle crunches': [
      { exerciseName: 'Dead bugs', sets, reps, restSeconds },
      { exerciseName: 'Leg raises', sets, reps, restSeconds },
    ],
    'Dead bugs': [
      { exerciseName: 'Bird dogs', sets, reps, restSeconds },
      { exerciseName: 'Hollow body hold', sets, reps: '20s', restSeconds },
    ],
    // Full body
    'Dumbbell thrusters': [
      { exerciseName: 'Goblet squats', sets, reps, restSeconds },
      { exerciseName: 'Burpees (no jump)', sets, reps, restSeconds },
    ],
    'Burpees': [
      { exerciseName: 'Squat thrust', sets, reps, restSeconds },
      { exerciseName: 'Burpees (no jump)', sets, reps, restSeconds },
    ],
    // Cardio
    'Run intervals': [
      { exerciseName: 'Jump rope intervals', sets, reps, restSeconds },
      { exerciseName: 'High knees intervals', sets, reps, restSeconds },
    ],
    'High knees': [
      { exerciseName: 'Marching in place', sets, reps, restSeconds },
      { exerciseName: 'Step touch', sets, reps, restSeconds },
    ],
    'Jumping jacks': [
      { exerciseName: 'Step jacks', sets, reps, restSeconds },
      { exerciseName: 'High knees', sets, reps, restSeconds },
    ],
  };
  return catalog[exerciseName] ?? [
    { exerciseName: 'Bodyweight squats', sets, reps, restSeconds },
    { exerciseName: 'Plank', sets, reps: '30s', restSeconds },
  ];
}

interface LocationState {
  template?: SessionTemplate;
}

export function ActiveSessionScreen() {
  const sessionMotionRepCountingEnabled = false;
  const { missionId } = useParams<{ missionId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);
  const locState = (location.state as LocationState) ?? {};

  const sv3 = useSessionStore(s => s.sessionV3);
  const startSessionV3 = useSessionStore(s => s.startSessionV3);
  const setPhase = useSessionStore(s => s.setPhase);
  const completeSet = useSessionStore(s => s.completeSet);
  const completePartialSet = useSessionStore(s => s.completePartialSet);
  const setDifficultyFeedback = useSessionStore(s => s.setDifficultyFeedback);
  const tickRest = useSessionStore(s => s.tickRest);
  const skipRest = useSessionStore(s => s.skipRest);
  const advanceBlock = useSessionStore(s => s.advanceBlock);
  const tickElapsed = useSessionStore(s => s.tickElapsed);
  const pauseSession = useSessionStore(s => s.pauseSession);
  const resumeSession = useSessionStore(s => s.resumeSession);
  const openSwapAlternatives = useSessionStore(s => s.openSwapAlternatives);
  const confirmSwap = useSessionStore(s => s.confirmSwap);
  const cancelSwap = useSessionStore(s => s.cancelSwap);
  const dismissWeightLog = useSessionStore(s => s.dismissWeightLog);
  const clearFocusSelection = useSessionStore(s => s.clearFocusSelection);
  const endSession = useSessionStore(s => s.endSession);

  const [diffSelection, setDiffSelection] = useState<string | null>(null);
  const [missionProgress, setMissionProgress] = useState<number>(0);
  const [missionSessionsRemaining, setMissionSessionsRemaining] = useState<number | null>(null);
  const [livefarigueLabel, setLiveFatigueLabel] = useState<string>('Fresh');
  const [adaptationNote, setAdaptationNote] = useState<string>('');
  const [substitutionWarnings, setSubstitutionWarnings] = useState<{ original: string; substitute: string; reason: string }[]>([]);
  const [partialSetOpen, setPartialSetOpen] = useState(false);
  const [partialSetReps, setPartialSetReps] = useState(1);
  // Pause warning: track which threshold has been acknowledged so we don't re-show it
  const [pauseWarnDismissed, setPauseWarnDismissed] = useState<'none' | 'warned' | 'capped'>('none');
  const [motionRepCount, setMotionRepCount] = useState(0);
  const [guidedPaceOn, setGuidedPaceOn] = useState(false);
  const [finalizeError, setFinalizeError] = useState('');
  const lastPeakRef = useRef<number>(0);
  const MOTION_THRESHOLD = 12;
  const MOTION_DEBOUNCE = 350;
  const elapsedRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const restRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const summaryNavigationRef = useRef(false);
  const sessionLocationCapturedRef = useRef(false);

  // Initialize session from template passed via location state, applying injury substitutions
  useEffect(() => {
    if (sv3 || !missionId || !locState.template) return;

    const template = locState.template;
    const restrictions = readActiveRestrictions();
    if (restrictions.length > 0) {
      // Apply safe substitutes and record warnings for display.
      const warnings: { original: string; substitute: string; reason: string }[] = [];
      const adjustedBlocks = template.blocks.map(block => {
        const { substituteName, restricted, reason } = getSafeSubstituteForRestrictions(block.exerciseName, restrictions);
        if (restricted && reason) {
          warnings.push({ original: block.exerciseName, substitute: substituteName, reason });
          return { ...block, exerciseName: substituteName, notes: `[Safe sub: ${reason}]` };
        }
        return block;
      });
      setSubstitutionWarnings(warnings);
      startSessionV3(missionId, { ...template, blocks: adjustedBlocks });
      return;
    }

    startSessionV3(missionId, template);
  }, [locState.template, missionId, startSessionV3, sv3]);

  // Load current mission progress and sessions remaining for the pre-session overview
  useEffect(() => {
    const id = missionId ?? sv3?.missionId;
    if (!id) return;
    services.missions.getMissionDetail(id).then(m => {
      setMissionProgress(m.progress);
      const done = Math.floor(m.progress * (m.requirements.length || 1));
      const remaining = Math.max(0, m.requirements.length - done);
      setMissionSessionsRemaining(remaining);
    }).catch(() => { /* first session has no mission record */ });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId, sv3?.missionId]);

  // Load adaptation note so the pre-session card can show tuning context
  useEffect(() => {
    const profile = readAdaptationProfile();
    const note = profile.nextSessionTuning.intensityNote;
    if (note) setAdaptationNote(note);
  }, []);

  // Load live fatigue label
  useEffect(() => {
    const fat = readFatigue();
    const val = fat.value;
    if (val <= 25) setLiveFatigueLabel('Fresh');
    else if (val <= 50) setLiveFatigueLabel('Active');
    else if (val <= 75) setLiveFatigueLabel('Strained');
    else setLiveFatigueLabel('Overloaded');
  }, []);

  // Elapsed timer — runs during block-active and resting phases
  useEffect(() => {
    if (!sv3 || sv3.isPaused) return;
    if (sv3.phase === 'block-active' || sv3.phase === 'resting') {
      elapsedRef.current = setInterval(tickElapsed, 1000);
    }
    return () => { if (elapsedRef.current) clearInterval(elapsedRef.current); };
  }, [sv3?.phase, sv3?.isPaused, tickElapsed]);

  // Rest countdown timer
  useEffect(() => {
    if (!sv3 || sv3.phase !== 'resting') return;
    restRef.current = setInterval(() => {
      tickRest();
    }, 1000);
    return () => { if (restRef.current) clearInterval(restRef.current); };
  }, [sv3?.phase, tickRest]);

  // When rest hits 0, go back to block-active
  useEffect(() => {
    const restBlock = sv3?.blocks[sv3.currentBlockIndex];
    if (
      sv3?.phase === 'resting'
      && sv3.restSecondsRemaining <= 0
      && restBlock
      && restBlock.completedSets < restBlock.targetSets
    ) {
      setPhase('block-active');
    }
  }, [setPhase, sv3]);

  const currentBlock = sv3?.blocks[sv3.currentBlockIndex];
  const currentTemplateBlock = sv3?.templateBlocks[sv3.currentBlockIndex];
  const totalBlocks = sv3?.totalBlocks ?? 0;
  const elapsed = sv3?.elapsedSeconds ?? 0;
  const progressPct = totalBlocks > 0 && sv3 ? (sv3.currentBlockIndex / totalBlocks) * 100 : 0;
  const activeFocusTarget = sv3?.focusTarget ?? null;

  useEffect(() => {
    if (!sv3 || !currentBlock) return;
    const guide = deriveRepTiming(sv3.workoutType, sv3.tier, currentBlock.exerciseName);
    setGuidedPaceOn(
      guide.mode === 'effort-rhythm'
        ? shouldShowRepTimingByDefault(sv3.tier, currentBlock.exerciseName, sv3.workoutType)
        : false,
    );
  }, [sv3?.tier, sv3?.workoutType, sv3?.currentBlockIndex, currentBlock?.exerciseName]);

  useEffect(() => {
    if (!sv3 || sessionLocationCapturedRef.current) return;
    sessionLocationCapturedRef.current = true;
    void requestSessionLocation().then((locationSample) => {
      if (!locationSample) return;
      appendSessionLocation({
        ...locationSample,
        sessionId: `${sv3.missionId}-${sv3.startTime}`,
        recordedAt: new Date().toISOString(),
      });
    });
  }, [sv3]);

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

    const DevMotion = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<PermissionState>;
    };
    if (typeof DevMotion.requestPermission === 'function') {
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
    if (currentTemplateBlock?.trackingMethod !== 'motion') return;
    if (typeof currentBlock?.targetReps !== 'number') return;
    if (motionRepCount < currentBlock.targetReps) return;
    // Small delay so the user sees the green "target hit" state before auto-advancing
    const timer = setTimeout(() => {
      completeSet();
      setMotionRepCount(0);
    }, 800);
    return () => clearTimeout(timer);
  }, [sessionMotionRepCountingEnabled, motionRepCount, currentBlock?.targetReps, currentTemplateBlock?.trackingMethod, completeSet]);

  useEffect(() => {
    if (sv3?.phase !== 'block-active') {
      setPartialSetOpen(false);
    }
  }, [sv3?.phase, sv3?.currentBlockIndex]);

  // Read trust tier once on mount — stable per session
  useEffect(() => {
    if (!sv3 || !currentBlock || sv3.phase !== 'resting') return;
    if (currentBlock.completedSets >= currentBlock.targetSets) {
      setPhase('block-complete');
    }
  }, [currentBlock?.completedSets, currentBlock?.targetSets, setPhase, sv3?.phase]);

  const handleEndSession = useCallback(async () => {
    if (!sv3) return;
    if (!currentUserId) {
      setFinalizeError('No authenticated hunter session found. Please log in again before finalizing this workout.');
      setPhase('paused');
      return;
    }
    const snapshot = finalizeSnapshotBlocks({ ...sv3 });
    const blocksDone = snapshot.blocks.filter(b => b.done).length;
    const previousProgression = readProgression();
    const previousFatigue = readFatigue();
    const previousAdaptation = readAdaptationProfile();
    const previousFeedback = readFeedback();
    const prevLevel = previousProgression.level;
    setFinalizeError('');

    // Compute SQS v5 with full component breakdown (includes pause abuse rules)
    const justRightCount = snapshot.difficultyFeedback.filter(f => f === 'just-right').length;
    const medianRest = snapshot.templateBlocks.length > 0
      ? snapshot.templateBlocks.reduce((s, b) => s + b.restSeconds, 0) / snapshot.templateBlocks.length
      : 60;
    const { score: sqs, components: sqsComponents } = computeSQSv5Detailed({
      blocksDone,
      totalBlocks: snapshot.totalBlocks,
      justRightRatings: justRightCount,
      totalRatings: snapshot.difficultyFeedback.length,
      totalPauseDurationSeconds: snapshot.totalPauseDurationSeconds,
      prescribedRestPerSetSeconds: medianRest,
      setsCompleted: snapshot.blocks.reduce((s, b) => s + b.completedSets, 0),
    });

    // Persist difficulty feedback for future prescription adaptation
    if (blocksDone > 0 && snapshot.difficultyFeedback.length > 0) {
      persistFeedback(snapshot.difficultyFeedback);
    }

    // Persist adaptation profile with this session's signals
    const completionRatioForAdaptation = snapshot.totalBlocks > 0 ? blocksDone / snapshot.totalBlocks : 0;
    if (blocksDone > 0) {
      persistAdaptationProfile(snapshot.difficultyFeedback, completionRatioForAdaptation, snapshot.workoutType);
    }

    // Persist fatigue increase from this session
    if (blocksDone > 0) {
      applySessionFatigue(blocksDone);
    }

    // Persist XP, stat gains, and session tracking data (including SQS for Analyst skill)
      const { awardedXp, completionRatio } = applySessionProgression(
        snapshot.xpEarned,
        blocksDone,
        snapshot.workoutType,
        sqs,
        snapshot.difficultyFeedback,
        snapshot.focusTarget,
        snapshot.totalBlocks,
      );

    const progressionAfter = readProgression();
    const fatigueAfter = readFatigue();
    const adaptationAfter = readAdaptationProfile();
    const feedbackAfter = readFeedback();

    try {
      const remoteResult = await finalizeSupabaseSessionRun({
        userId: currentUserId,
        session: { ...snapshot, computedSqs: sqs, sqsComponents },
        sqs,
        sqsComponents,
        awardedXp,
        completionRatio,
        progression: progressionAfter,
        fatigue: fatigueAfter,
        adaptation: adaptationAfter,
        feedbackState: feedbackAfter,
      });

      if (snapshot.missionId && snapshot.missionId !== 'exam') {
        try {
          const detail = await services.missions.getMissionDetail(snapshot.missionId);
          const step = detail.requirements.length > 0 ? 1 / detail.requirements.length : 1;
          const delta = step * completionRatio;
          if (delta > 0) {
            await services.missions.updateMissionProgress(snapshot.missionId, delta);
          }
        } catch {
          // Some sessions are not mission-backed (for example onboarding intros),
          // and mission sync should never block a valid cloud-finalized session.
        }
      }

      // Reset pause tracking for next session only after remote finalization succeeds.
      resetPauseTracking();

      const summaryState = {
        summaryV3: { ...snapshot, computedSqs: sqs, sqsComponents },
        leveledUp: remoteResult.leveledUp,
        newLevel: remoteResult.newLevel,
        prevLevel,
        awardedXp: remoteResult.awardedXp,
        completionRatio: remoteResult.completionRatio,
      };

      clearFocusSelection();
      endSession();

      if (remoteResult.leveledUp) {
        navigate('/level-up', {
          state: {
            newLevel: remoteResult.newLevel,
            prevLevel,
            returnTo: '/session/complete',
            returnState: summaryState,
          },
        });
        return;
      }

      navigate('/session/complete', {
        state: summaryState,
      });
    } catch (error) {
      writeProgressionSnapshot(previousProgression);
      writeFatigueState(previousFatigue);
      writeAdaptationProfileSnapshot(previousAdaptation);
      writeFeedbackState(previousFeedback);
      setFinalizeError(error instanceof Error ? error.message : 'Failed to finalize this session in the cloud.');
      setPhase('paused');
      return;
    }
  }, [currentUserId, sv3, clearFocusSelection, endSession, navigate, setPhase]);

  const handleConfirmEnd = useCallback(() => {
    void handleEndSession();
  }, [handleEndSession]);

  const handleSkipWeightLog = useCallback(() => {
    dismissWeightLog();
  }, [dismissWeightLog]);

  useEffect(() => {
    if (sv3?.phase !== 'summary') {
      summaryNavigationRef.current = false;
      return;
    }
    if (summaryNavigationRef.current) return;
    summaryNavigationRef.current = true;
    void handleEndSession();
  }, [handleEndSession, sv3?.phase]);

  if (!sv3) {
    return (
      <div className={styles.screen}>
        <div className={styles.empty}>
          {locState.template ? 'Preparing session...' : 'No active session.'}
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Pre-Session Overview (Screen 1)
  // ──────────────────────────────────────
  if (sv3.phase === 'pre-session') {
    const tierLabel = TIER_LABELS[sv3.tier] ?? sv3.tier;
    const estMinutes = sv3.templateBlocks.reduce((sum, b) => sum + b.sets * (b.restSeconds + 30), 0) / 60;
    const avgSets = Math.round(sv3.templateBlocks.reduce((sum, b) => sum + b.sets, 0) / sv3.totalBlocks);

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgPurple}`} />
        <ScanLines />
        <CornerBrackets />

        <div className={styles.scrollContent}>
          <div className={styles.pd}>
            <p className={styles.stag}>// Prescribed session</p>
            <p className={styles.dateLine}>
              {new Date().toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })} - {WORKOUT_LABEL[sv3.workoutType] ?? sv3.workoutType} - {tierLabel}
            </p>

            {/* Session header card */}
            <div className={styles.headerCard}>
              <div className={styles.headerAccent} />
              <div className={styles.headerTop}>
                <div>
                  <h2 className={styles.headerTitle}>{WORKOUT_LABEL[sv3.workoutType] ?? sv3.missionTitle}</h2>
                  <p className={styles.headerSub}>Primary: {sv3.workoutType.replace('-', ' ')} - {tierLabel}</p>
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
                  style={{ borderColor: FATIGUE_STATE_COLORS[livefarigueLabel] ?? '#00ff88' }}>
                  <p className={styles.headerStatVal}
                    style={{ color: FATIGUE_STATE_COLORS[livefarigueLabel] ?? '#00ff88' }}>
                    {livefarigueLabel}
                  </p>
                  <p className={styles.headerStatLabel}>Fatigue</p>
                </div>
              </div>

              {/* XP efficiency badge */}
              {(() => {
                const mult = FATIGUE_XP_MULTIPLIERS[livefarigueLabel] ?? 1.0;
                const baseXpEst = totalBlocks * avgSets * 28;
                const projectedXp = Math.round(baseXpEst * mult);
                const multColor = mult >= 1.0 ? '#00ff88' : mult >= 0.75 ? '#ffc040' : '#ff7a20';
                return (
                  <div style={{
                    marginTop: 10, padding: '6px 10px',
                    background: `${multColor}10`, border: `0.5px solid ${multColor}30`,
                    borderRadius: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <span style={{ fontSize: 10, color: multColor, fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>
                      XP EFFICIENCY - {livefarigueLabel.toUpperCase()}
                    </span>
                    <span style={{ fontSize: 11, color: multColor }}>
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
              const descColor = isWarmCool ? '#0a2015' : '#0d2a46';
              const numColor = i === 1 ? '#00b8ff' : '#0d2a46';
              const label = getBlockLabel(sv3.templateBlocks, i);
              const media = lookupExerciseMedia(block.exerciseName);
              const previewAsset = lookupExercisePosePreviewAsset(block.exerciseName);
              const previewMedia = previewAsset
                ? { ...media, primaryMediaType: 'photo' as const, photoAsset: previewAsset }
                : media;

              return (
                <div key={i} className={styles.blockRow}>
                  <div className={styles.blockRowAccent} style={{ background: borderColor }} />
                  <ExercisePostureCard media={previewMedia} mini />
                  <div className={styles.blockRowText}>
                    <p className={styles.blockRowTitle} style={{ color: titleColor }}>
                      {label} - {block.exerciseName}
                    </p>
                    <p className={styles.blockRowDesc} style={{ color: descColor }}>
                      {block.sets} sets - {block.reps} reps - {block.restSeconds}s rest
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
                background: '#020509', border: '0.5px solid #0d2a46',
                borderRadius: 4,
              }}>
                <p style={{ fontSize: 10, color: '#7ec8e8', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 2 }}>// SYSTEM ADAPTATION</p>
                <p style={{ fontSize: 10, color: '#4a4a6a', lineHeight: 1.5 }}>{adaptationNote}</p>
              </div>
            ) : null}

            {/* Injury mode / restriction substitutions */}
            {substitutionWarnings.length > 0 && (
              <div style={{
                marginBottom: 8, padding: '8px 10px',
                background: '#1a0800', border: '0.5px solid #ff7a2040',
                borderRadius: 4,
              }}>
                <p style={{ fontSize: 10, color: '#ff7a20', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 6 }}>// INJURY MODE - SUBSTITUTIONS ACTIVE</p>
                {substitutionWarnings.map((w, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 4 }}>
                    <span style={{ fontSize: 7, color: '#ff7a20', marginTop: 4, flexShrink: 0 }}>◆</span>
                    <p style={{ fontSize: 10, color: '#8a4a2a', lineHeight: 1.5 }}>
                      <span style={{ color: '#4a4a6a', textDecoration: 'line-through' }}>{w.original}</span>
                      {' -> '}
                      <span style={{ color: '#ffc040' }}>{w.substitute}</span>
                      {' '}
                      <span style={{ color: '#4a4a6a' }}>({w.reason})</span>
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Mission link */}
            <div className={styles.missionLink}>
              <div>
                <p className={styles.missionLinkLabel}>Counts toward</p>
                <p className={styles.missionLinkText}>{sv3.missionTitle}</p>
                {missionSessionsRemaining !== null && (
                  <p style={{ fontSize: 10, color: '#0d2a46', marginTop: 2 }}>
                    {missionSessionsRemaining > 0
                      ? `${missionSessionsRemaining} session${missionSessionsRemaining > 1 ? 's' : ''} remaining`
                      : 'Final session - mission complete after this'}
                  </p>
                )}
              </div>
              <span className={styles.missionLinkPct}>
                {Math.round(missionProgress * 100)}% {'->'}
              </span>
            </div>

            <button className={styles.primaryBtn} onClick={() => setPhase('block-active')}>
              <span className={styles.shim} />
              Start session
            </button>
            <button className={styles.ghostBtn} onClick={() => navigate(-1)}>
              Schedule for later
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Pause warning banner ────────────────────────────────────────────────────
  // Shown as a fixed overlay when cumulative pause exceeds 10 min (warn) or
  // 15 min (cap). Dismissed independently per threshold.
  const totalPauseSec = sv3.totalPauseDurationSeconds;
  const pauseCapThreshold = 900;   // 15 min → SQS capped at 60
  const pauseWarnThreshold = 600;  // 10 min → approaching cap

  const pauseWarnVisible =
    (totalPauseSec >= pauseCapThreshold && pauseWarnDismissed !== 'capped') ||
    (totalPauseSec >= pauseWarnThreshold && totalPauseSec < pauseCapThreshold && pauseWarnDismissed === 'none');

  const isCapped = totalPauseSec >= pauseCapThreshold;

  function renderPauseWarning() {
    if (!pauseWarnVisible) return null;
    return (
      <div className={styles.pauseWarnOverlay}>
        <div className={styles.pauseWarnSheet}>
          <div className={styles.pauseWarnAccent} style={{ background: isCapped ? '#ff7a20' : '#ffc040' }} />
          <div className={styles.pauseWarnTop}>
            <p className={styles.pauseWarnTag} style={{ color: isCapped ? '#ff7a20' : '#ffc040' }}>
              {isCapped ? '// SQS cap active' : '// Pause warning'}
            </p>
            <button
              className={styles.pauseWarnClose}
              onClick={() => setPauseWarnDismissed(isCapped ? 'capped' : 'warned')}
              aria-label="Dismiss pause warning"
            >
              ✕
            </button>
          </div>
          <p className={styles.pauseWarnTitle}>
            {isCapped
              ? `Pause limit reached — SQS capped at 60`
              : `Approaching pause limit (${Math.floor(totalPauseSec / 60)} min)`}
          </p>
          <p className={styles.pauseWarnBody}>
            {isCapped
              ? 'Total pause time has exceeded 15 min. Your SQS score is now capped at 60 for this session. Keep going — blocks completed still count toward XP and rank.'
              : 'You have used over 10 min of total pause time. Pausing more than 15 min total will cap your SQS at 60. Resume and finish strong.'}
          </p>
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Block Active (Screen 2)
  // ──────────────────────────────────────
  if (sv3.phase === 'block-active' && currentBlock) {
    const setNum = currentBlock.completedSets + 1;
    const targetSets = currentBlock.targetSets;
    const motionAccent = '#00b8ff';
    const poseBackgroundAsset = lookupExercisePoseBackground(currentBlock.exerciseName);
    const blockLabel = getBlockLabel(sv3.templateBlocks, sv3.currentBlockIndex);
    const targetReps = typeof currentBlock.targetReps === 'number' ? currentBlock.targetReps : null;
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
      ? getLastWeightForExercise(currentBlock.exerciseName)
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
        <div className={styles.exercisePoseBackdrop} aria-hidden="true">
          <img
            src={poseBackgroundAsset}
            alt=""
            className={styles.exercisePoseImage}
          />
        </div>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.hrMonitorOverlay}>
    <HRMonitor bpm={142} compact={true} bpmState="live" />
        </div>

        <div className={styles.flexContent}>
          <div className={styles.blockPills}>
            {sv3.blocks.map((block, index) => {
              const pillStateClass =
                block.done || index < sv3.currentBlockIndex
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

          <div className={styles.blockActiveHeader}>
            <p className={styles.blockActiveLabel}>
              Block {sv3.currentBlockIndex + 1} of {totalBlocks} - {blockLabel}
            </p>
            <p className={styles.exerciseLabel}>{currentBlock.exerciseName}</p>
            <p className={styles.blockActiveSetMeta}>Set {setNum} of {targetSets}</p>
          </div>

          <div className={styles.motionRepBlock}>
            {showMotionCounter && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <span className={styles.sensorDot} style={{ background: counterColor }} />
                <span className={styles.motionRepTarget}>// Motion sensor active</span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span
                key={showMotionCounter ? motionRepCount : `${currentBlock.exerciseName}-${setNum}`}
                className={`${styles.motionRepNumber} ${showMotionCounter ? styles.repCountPop : ''}`}
                style={{ color: showMotionCounter ? counterColor : 'var(--color-text-0)' }}
              >
                {showMotionCounter ? motionRepCount : targetReps ?? '--'}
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
                : `// ${parseTargetRange(currentBlock.targetReps)} prescribed`}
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
                        setGuidedPaceOn((prev) => !prev);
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
                    <span className={styles.paceMetricValue}>last logged x{lastLoggedWeight.setCount}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className={styles.actionBar}>
            <button className={styles.setDoneBtn} onClick={() => {
              completeSet();
              setMotionRepCount(0);
            }}>
              <span className={styles.shim} />
              Set done
            </button>
            <div className={styles.secondaryRow}>
              {canLogPartialSet && (
                <button className={`${styles.secondaryBtn} ${styles.secondaryBtnWarn}`} onClick={openPartialSetSheet}>
                  Can't finish set
                </button>
              )}
              <button className={styles.secondaryBtn} onClick={() => {
                const alts = getSwapAlternatives(
                  currentBlock.exerciseName,
                  currentBlock.targetSets,
                  currentBlock.targetReps,
                  currentBlock.restSeconds,
                );
                openSwapAlternatives(alts);
              }}>Swap exercise</button>
              <button className={styles.secondaryBtn} onClick={pauseSession}>Pause</button>
            </div>
          </div>

          {/* Swap alternatives sheet */}
          {partialSetOpen && canLogPartialSet && targetReps !== null && (
            <div className={styles.partialSheet}>
              <p className={styles.swapTitle}>// Log partial set</p>
              <p className={styles.partialHelp}>
                Record the reps you actually completed. The app will scale this set instead of awarding the full prescribed reps.
              </p>

              <div className={styles.partialCountRow}>
                <button
                  type="button"
                  className={styles.partialStepperBtn}
                  onClick={() => adjustPartialSetReps(-1)}
                  aria-label="Decrease completed reps"
                >
                  -
                </button>
                <div className={styles.partialRepReadout}>
                  <span className={styles.partialRepNumber}>{partialSetReps}</span>
                  <span className={styles.partialRepMeta}>of {targetReps} reps</span>
                </div>
                <button
                  type="button"
                  className={styles.partialStepperBtn}
                  onClick={() => adjustPartialSetReps(1)}
                  aria-label="Increase completed reps"
                >
                  +
                </button>
              </div>

              <div className={styles.partialQuickRow}>
                {[0.25, 0.5, 0.75].map((ratio) => {
                  const reps = Math.max(1, Math.min(targetReps - 1, Math.round(targetReps * ratio)));
                  return (
                    <button
                      key={ratio}
                      type="button"
                      className={styles.partialQuickBtn}
                      onClick={() => setPartialSetReps(reps)}
                    >
                      {reps} reps
                    </button>
                  );
                })}
              </div>

              <div className={styles.partialActionRow}>
                <button className={styles.swapCancel} onClick={() => setPartialSetOpen(false)}>
                  Cancel
                </button>
                <button className={styles.partialConfirmBtn} onClick={applyPartialSet}>
                  Save partial set
                </button>
              </div>
            </div>
          )}

          {sv3.swapAlternatives && (
            <div className={styles.swapSheet}>
              <p className={styles.swapTitle}>// Choose alternative</p>
              {sv3.swapAlternatives.map((alt, idx) => (
                <button key={idx} className={styles.swapOption} onClick={() => confirmSwap(alt)}>
                  <span className={styles.swapExName}>{alt.exerciseName}</span>
                  <span className={styles.swapExDetail}>{alt.sets}x{alt.reps}</span>
                </button>
              ))}
              <button className={styles.swapCancel} onClick={cancelSwap}>Cancel</button>
            </div>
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
    const repsTarget = typeof currentBlock.targetReps === 'number' ? currentBlock.targetReps : 10;
    const isWeighted = isWeightedExercise(currentBlock.exerciseName);
    const lastLoggedWeight = getLastWeightForExercise(currentBlock.exerciseName);
    const loggedReps = sv3.lastSetRecordedReps ?? repsTarget;
    const loggedTarget = sv3.lastSetTargetReps ?? repsTarget;
    const partialSet = sv3.lastSetWasPartial ?? false;
    const lastSetXp = sv3.lastSetXpEarned ?? 28;

    return (
      <>
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgGreen}`} />
        <ScanLines />
        <CornerBrackets color="#0a2a14" />

        <div className={styles.flexContent}>
          {/* Top bar */}
          <div className={styles.topBar}>
            <span className={`${styles.sysTag} ${styles.sysTagGreen}`}>// Rest period</span>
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
                Set {setJustDone} {partialSet ? 'logged' : 'complete'} \u2014 {loggedReps}/{loggedTarget} reps
              </p>
              <p className={styles.setFeedbackSub}>
                +{lastSetXp} XP {partialSet ? '\u00b7 Partial effort recorded' : '\u00b7 Strength +0.4'}
              </p>
            </div>
          </div>

          {/* Weight log prompt — rendered as modal overlay (see WeightLogModal below) */}

          {/* Difficulty feedback */}
          <div className={styles.diffCard}>
            <p className={styles.diffHeader}>How was that set?</p>
            <div className={styles.diffRow}>
              {(['too-easy', 'just-right', 'too-hard'] as const).map(fb => {
                const isActive = diffSelection === fb;
                const labels = {
                  'too-easy': ['Too easy', 'More reps'],
                  'just-right': ['Just right', 'Keep range'],
                  'too-hard': ['Too hard', 'Reduce reps'],
                };
                return (
                  <button key={fb}
                    className={`${styles.diffBtn} ${isActive ? styles.diffBtnActive : ''}`}
                    onClick={() => {
                      setDiffSelection(fb);
                      setDifficultyFeedback(fb);
                    }}>
                    <p className={`${styles.diffBtnTitle} ${isActive ? styles.diffBtnTitleActive : ''}`}>{labels[fb][0]}</p>
                    <p className={`${styles.diffBtnSub} ${isActive ? styles.diffBtnSubActive : ''}`}>{labels[fb][1]}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rest timer */}
          <div className={styles.restTimerArea}>
            <p className={styles.restLabel}>Rest</p>
            <div className={styles.restTimer}>{formatRestTime(sv3.restSecondsRemaining)}</div>
            <p className={styles.restPrescribed}>{currentBlock.restSeconds} seconds prescribed</p>
          </div>

          {/* Next set preview */}
          {!isBlockDone && (
            <div className={styles.nextSetPreview}>
              <div className={styles.nextSetInfo}>
                <p className={styles.nextSetLabel}>Next up</p>
                <p className={styles.nextSetName}>Set {setJustDone + 1} of {totalSets} - {currentBlock.exerciseName}</p>
                <p className={styles.nextSetDetail}>Target: {currentBlock.targetReps} reps{setJustDone + 1 === totalSets ? ' - Final set' : ''}</p>
              </div>
              {setJustDone + 1 === totalSets && <span className={styles.nextSetTag}>Last set</span>}
            </div>
          )}

          <div style={{ flex: 1 }} />

          <button className={styles.skipRestBtn} onClick={skipRest}>
            Skip rest - start set now
          </button>
        </div>
      </div>

      {/* Weight log modal overlay — shown when a weighted set completes */}
      {isWeighted && sv3.weightLogPending && (
        <WeightLogModal
          exerciseName={currentBlock.exerciseName}
          setNumber={currentBlock.completedSets}
          totalSets={currentBlock.targetSets}
          lastWeight={lastLoggedWeight}
          onSave={(kg) => {
            logWeightForExercise(currentBlock.exerciseName, kg, currentBlock.completedSets);
            dismissWeightLog();
          }}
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
    const lastLoggedWeight = doneBlock ? getLastWeightForExercise(doneBlock.exerciseName) : null;
    const blockXp = sv3.blockXpEarned;
    const bonusXp = Math.round(blockXp * 0.12);
    const nextIdx = sv3.currentBlockIndex + 1;
    const nextBlock = nextIdx < totalBlocks ? sv3.templateBlocks[nextIdx] : null;
    const isLast = nextIdx >= totalBlocks;
    const sessionXpPct = Math.min(100, (sv3.xpEarned / 500) * 100);

    return (
      <>
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgPurple}`} />
        <ScanLines />
        <CornerBrackets />

        <div className={styles.centerContent}>
          <p className={`${styles.sysTag} ${styles.sysTagPurple}`} style={{ letterSpacing: '0.2em', marginBottom: 12 }}>// Block complete</p>

          {/* Hexagonal sigil */}
          <svg className={styles.sigil} viewBox="0 0 80 80">
            <polygon points="40,4 72,22 72,58 40,76 8,58 8,22" fill="#091828" stroke="#00b8ff" strokeWidth="1.5"/>
            <path d="M28 40 L36 48 L54 30" fill="none" stroke="#7ec8e8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>

          <h2 className={styles.bcTitle}>{blockLabel} block done</h2>
          <p className={styles.bcSub}>{totalSets} sets - {totalReps} total reps</p>

          {/* Block XP card */}
          <div className={styles.blockXpCard}>
            <div className={styles.blockXpAccent} />
            <p className={styles.blockXpLabel}>Block XP earned</p>
            <p className={styles.blockXpVal}>+{blockXp + bonusXp}</p>
            <p className={styles.blockXpNote}>Base {blockXp} + Iron Body bonus {bonusXp}</p>
            <div className={styles.blockXpTrack}>
              <div className={styles.blockXpFill} style={{ width: `${sessionXpPct}%` }}>
                <span className={styles.shim} />
              </div>
            </div>
            <div className={styles.blockXpFooter}>
              <span>Session XP: {sv3.xpEarned}</span>
              <span>To next level: {500 - sv3.xpEarned}</span>
            </div>
          </div>

          {/* Stat feedback */}
          <div className={styles.statFeedbackRow}>
            <div className={styles.statFeedbackBox}>
              <p className={styles.sfLabel} style={{ color: '#00ff88' }}>+Strength</p>
              <p className={styles.sfSub} style={{ color: '#0a2015' }}>Growing</p>
            </div>
            <div className={styles.statFeedbackBox}>
              <p className={styles.sfLabel} style={{ color: '#0d2a46' }}>Stamina</p>
              <p className={styles.sfSub} style={{ color: '#12102a' }}>No change</p>
            </div>
            <div className={styles.statFeedbackBox} style={{ borderColor: '#00b8ff' }}>
              <p className={styles.sfLabel} style={{ color: '#7ec8e8' }}>Iron Body</p>
              <p className={styles.sfSub} style={{ color: '#0d2a46' }}>86% {'->'} II</p>
            </div>
          </div>

          {/* Weight log prompt — rendered as modal overlay (see WeightLogModal below) */}

          {/* Next block preview */}
          {nextBlock && (
            <div className={styles.nextBlockCard}>
              <div>
                <p className={styles.nbLabel}>Up next</p>
                <p className={styles.nbTitle}>{getBlockLabel(sv3.templateBlocks, nextIdx)} - {nextBlock.exerciseName}</p>
                <p className={styles.nbDetail}>{nextBlock.sets} sets - {nextBlock.reps} reps</p>
              </div>
              <span className={styles.nbTag}>Block {nextIdx + 1} {'->'}</span>
            </div>
          )}

          <button className={styles.primaryBtn} onClick={() => {
            if (isLast) {
              void handleEndSession();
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
          exerciseName={doneBlock.exerciseName}
          setNumber={doneBlock.completedSets}
          totalSets={doneBlock.completedSets}
          lastWeight={lastLoggedWeight}
          onSave={(kg) => {
            logWeightForExercise(doneBlock.exerciseName, kg, doneBlock.completedSets);
            dismissWeightLog();
          }}
          onSkip={handleSkipWeightLog}
        />
      )}
      </>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Mid-Session System Message (Screen 5)
  // ──────────────────────────────────────
  if (sv3.phase === 'mid-message') {
    const blocksDone = sv3.blocks.filter(b => b.done).length;

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgPurple}`} />
        <ScanLines />
        <CornerBrackets color="#1a4060" />

        <div className={styles.centerContent}>
          {/* Spinning sigil */}
          <div className={styles.spinSigil}>
            <svg viewBox="0 0 80 80" width="80" height="80">
              <polygon points="40,6 70,23 70,57 40,74 10,57 10,23" fill="none" stroke="#1e1848" strokeWidth="0.8" strokeDasharray="3 2" style={{ transformOrigin: '40px 40px', animation: 'spin 12s linear infinite' }}/>
              <polygon points="40,12 64,26 64,54 40,68 16,54 16,26" fill="none" stroke="#120e28" strokeWidth="0.8" strokeDasharray="5 4" style={{ transformOrigin: '40px 40px', animation: 'spin 20s linear infinite reverse' }}/>
              <polygon points="40,18 58,29 58,51 40,62 22,51 22,29" fill="#0d0c22" stroke="#00b8ff" strokeWidth="1.5"/>
              <text x="40" y="44" textAnchor="middle" fill="#7ec8e8" fontSize="22" fontWeight="500" fontFamily="var(--font-sans)">S</text>
            </svg>
          </div>

          <p className={styles.sysLabel}>// System</p>
          <h2 className={styles.sysTitle}>You are at {Math.round((blocksDone / totalBlocks) * 100)}% capacity.</h2>
          <p className={styles.sysQuote}>
            The system is watching. Your output is consistent. The second half begins now.
          </p>

          {/* Progress stats */}
          <div className={styles.midStatsCard}>
            <div className={styles.midStatCol}>
              <p className={styles.midStatVal}>{blocksDone} / {totalBlocks}</p>
              <p className={styles.midStatLabel}>Blocks done</p>
            </div>
            <div className={styles.midStatCol}>
              <p className={styles.midStatVal}>+{sv3.xpEarned}</p>
              <p className={styles.midStatLabel}>XP so far</p>
            </div>
            <div className={styles.midStatCol}>
              <p className={styles.midStatVal} style={{ color: '#00ff88' }}>{livefarigueLabel}</p>
              <p className={styles.midStatLabel}>Fatigue</p>
            </div>
          </div>

          <button className={styles.primaryBtn} onClick={() => setPhase('block-active')}>
            <span className={styles.shim} />
            Continue
          </button>
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────
  // PHASE: Paused (Screen 6)
  // ──────────────────────────────────────
  if (sv3.phase === 'paused') {
    const blocksDone = sv3.blocks.filter(b => b.done).length;
    const blockLabel = getBlockLabel(sv3.templateBlocks, sv3.currentBlockIndex);

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgDim}`} />
        <ScanLines />
        <CornerBrackets />

        <div className={styles.centerContent}>
          <p className={`${styles.sysTag} ${styles.sysTagMuted}`} style={{ letterSpacing: '0.2em', marginBottom: 12 }}>// Session paused</p>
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
                color: sv3.totalPauseDurationSeconds >= pauseCapThreshold
                  ? '#ff7a20'
                  : sv3.totalPauseDurationSeconds >= pauseWarnThreshold
                  ? '#ffc040'
                  : '#0d2a46',
              }}>
                {Math.floor(sv3.totalPauseDurationSeconds / 60)}m {sv3.totalPauseDurationSeconds % 60}s
              </span>
            </div>
          </div>

          {/* Pause threshold warning inline note */}
          {sv3.totalPauseDurationSeconds >= pauseWarnThreshold && (
            <p style={{
              fontSize: 10,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.07em',
              color: sv3.totalPauseDurationSeconds >= pauseCapThreshold ? '#ff7a20' : '#ffc040',
              textAlign: 'center',
              marginBottom: 8,
            }}>
              {sv3.totalPauseDurationSeconds >= pauseCapThreshold
                ? '// SQS capped at 60 — pause limit exceeded'
                : `// ${Math.floor((pauseCapThreshold - sv3.totalPauseDurationSeconds) / 60)}m ${(pauseCapThreshold - sv3.totalPauseDurationSeconds) % 60}s until SQS cap`}
            </p>
          )}

          {finalizeError && (
            <p style={{
              fontSize: 11,
              color: '#ff7a7a',
              lineHeight: 1.6,
              textAlign: 'center',
              marginBottom: 8,
              maxWidth: 280,
            }}>
              {finalizeError}
            </p>
          )}

          <button className={styles.resumeBtn} onClick={resumeSession}>
            <span className={styles.shim} />
            Resume session
          </button>
          <button className={styles.endEarlyBtn} onClick={() => setPhase('end-early')}>
            End session early
          </button>
          <p className={styles.pausedWarning}>
            Ending early logs partial XP and pro-rates stat gains for completed blocks.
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
      const potentialXp = blocksRemaining * 84;

    return (
      <div className={styles.screen}>
        <div className={`${styles.bg} ${styles.bgDanger}`} />
        <ScanLines />
        <CornerBrackets color="#2a1000" />

        <div className={styles.centerContent}>
          <p className={`${styles.sysTag} ${styles.sysTagDanger}`} style={{ letterSpacing: '0.2em', marginBottom: 12 }}>// End session early</p>

          {/* Warning sigil */}
          <svg className={styles.warnSigil} viewBox="0 0 70 70">
            <polygon points="35,4 64,20 64,50 35,66 6,50 6,20" fill="#120600" stroke="#ff7a20" strokeWidth="1.5"/>
            <line x1="35" y1="22" x2="35" y2="40" stroke="#ff7a20" strokeWidth="2.5" strokeLinecap="round"/>
            <circle cx="35" cy="48" r="2.5" fill="#ff7a20"/>
          </svg>

          <h2 className={styles.eeTitle}>End session now?</h2>
          <p className={styles.eeQuote}>
            The system will record what you completed. Partial sessions still count - but full sessions build momentum.
          </p>

          {/* Keep vs Lose */}
          <div className={styles.keepLoseCard}>
              <div className={styles.keepCol}>
                <p className={styles.keepColHeader}>You keep</p>
                <p className={styles.keepItem}>+{awardedXp} XP (banked)</p>
                <p className={styles.keepItem}>Strength +{(blocksDone * 0.6).toFixed(1)}</p>
                <p className={styles.keepItem}>{blocksDone} blocks logged</p>
                <p className={styles.keepItem}>{blocksDone > 0 ? 'Streak: maintained' : 'Streak: not updated'}</p>
            </div>
            <div className={styles.loseCol}>
              <p className={styles.loseColHeader}>You lose</p>
              <p className={styles.loseItem}>{blocksRemaining} remaining blocks</p>
              <p className={styles.loseItem}>+{potentialXp} potential XP</p>
              <p className={styles.loseItem}>Mission progress cap</p>
              <p className={styles.loseItem}>SQS penalty: -15</p>
            </div>
          </div>

          <button className={styles.primaryBtn} onClick={() => setPhase('paused')}>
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
  if (sv3.phase === 'summary') {
    return (
      <div className={styles.screen}>
        <div className={styles.empty}>Finalizing session...</div>
      </div>
    );
  }

  // Fallback
  return (
    <div className={styles.screen}>
      <div className={styles.empty}>Session state unknown.</div>
    </div>
  );
}
