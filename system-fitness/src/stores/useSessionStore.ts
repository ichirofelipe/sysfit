import { durationSeconds } from '../lib/workoutTarget';
import { create } from 'zustand';
import type {
  SessionState,
  SessionBlockState,
  WorkoutType,
  ExperienceTier,
  SessionTemplate,
  SessionBlock,
  SessionArchetype,
  SessionFocusTarget,
} from '../domain/types';
import type { SQSComponents } from '../lib/formulas';
import { readFocusMemory, rememberFocusSelection, type FocusMemoryMap } from '../services/sessionPersistence';

type SessionPhase = 'pre-session' | 'block-active' | 'resting' | 'block-complete' | 'paused' | 'end-early' | 'summary';

type DifficultyFeedback = 'too-easy' | 'just-right' | 'too-hard';

export interface SessionV3State extends SessionState {
  workoutType: WorkoutType;
  tier: ExperienceTier;
  blocks: SessionBlockState[];
  currentBlockIndex: number;
  totalBlocks: number;
  equipment?: SessionTemplate['equipment'];
  timedSeconds?: number;
  timerRunning?: boolean;
  phase: SessionPhase;
  currentSetIndex: number;
  restSecondsRemaining: number;
  xpEarned: number;
  blockXpEarned: number;
  isPaused: boolean;
  difficultyFeedback: DifficultyFeedback[];
  templateBlocks: SessionTemplate['blocks'];
  prescribedBlocks?: SessionTemplate['blocks'];
  /** ISO timestamp when the current pause was started; null if not paused */
  pauseStartedAt: string | null;
  /** Total accumulated pause duration in seconds for this session */
  totalPauseDurationSeconds: number;
  /** Number of times pause has been triggered in this session */
  pauseCount: number;
  /** Alternative blocks available for swapping the current block; null if not shown */
  swapAlternatives: SessionBlock[] | null;
  /** True when the current weighted block should prompt for load confirmation */
  weightLogPending: boolean;
  /** Runtime-computed SQS v5 score — set by handleEndSession before navigating to summary */
  computedSqs?: number;
  /** Detailed SQS component breakdown — set alongside computedSqs */
  sqsComponents?: SQSComponents;
  /** Focus choice that shaped this session prescription. */
  focusTarget?: SessionFocusTarget;
  /** Most recent set completion details for rest / feedback UI. */
  lastSetRecordedReps?: number;
  lastSetTargetReps?: number | null;
  lastSetXpEarned?: number;
  lastSetWasPartial?: boolean;
}

interface SessionStoreState {
  session: (SessionState & {
    workoutType?: WorkoutType;
    tier?: ExperienceTier;
    blocks?: SessionBlockState[];
    currentBlockIndex?: number;
    totalBlocks?: number;
  }) | null;
  sessionV3: SessionV3State | null;
  /** Player-selected session archetype (Rank C+ focus feature). Null = system decides. */
  selectedArchetype: SessionArchetype | null;
  /** Human-readable sub-focus label within the archetype (e.g. "Chest & triceps"). Null = balanced. */
  selectedFocus: string | null;
  /** Persisted remembered focus per archetype (v6 B+ behavior). */
  rememberedFocusByArchetype: FocusMemoryMap;
  startSession: (missionId: string, missionTitle: string) => void;
  startSessionV3: (missionId: string, template: SessionTemplate) => void;
  setPhase: (phase: SessionPhase) => void;
  completeSet: () => void;
  completePartialSet: (completedReps: number) => void;
  setDifficultyFeedback: (fb: DifficultyFeedback) => void;
  tickWorkout: () => void;
  addRest: () => void;
  skipRest: () => void;
  setTimerRunning: (running:boolean) => void;
  finishTimedSet: () => void;
  advanceBlock: (restrictedIndex?: number) => void;
  pauseSession: () => void;
  resumeSession: () => void;
  /** Show 2–3 swap alternatives for the current block */
  openSwapAlternatives: (alternatives: SessionBlock[]) => void;
  /** Swap the current block's exercise with the chosen alternative, hide panel */
  confirmSwap: (alternative: SessionBlock) => void;
  /** Cancel the swap panel without changing exercise */
  cancelSwap: () => void;
  /** Dismiss the weight-log prompt */
  dismissWeightLog: (kg?: number) => void;
  /** Persist the player's focus selection for the upcoming session */
  setFocusSelection: (target: SessionFocusTarget, remember?: boolean) => void;
  /** Refresh remembered focus state from the compatibility cache after cloud sync. */
  syncRememberedFocusFromStorage: () => void;
  /** Clear focus selection (after session ends or if player navigates away) */
  clearFocusSelection: () => void;
  updateSession: (update: Partial<SessionState>) => void;
  endSession: () => void;
}

const BASE_XP_PER_SET = 28;

function isWeightedExerciseName(exerciseName: string): boolean {
  return /dumbbell|barbell|band|goblet|thruster|press|row|deadlift/i.test(exerciseName);
}

export function pauseSeconds(session: SessionV3State, now = Date.now()) {
  const started = Date.parse(session.pauseStartedAt ?? '');
  const current = Number.isFinite(started) ? Math.max(0, Math.floor((now - started) / 1000)) : 0;
  return session.totalPauseDurationSeconds + current;
}

function applySetCompletion(state: SessionV3State, completedRepsInput: number): SessionV3State {
  const block = state.blocks[state.currentBlockIndex];
  if (state.phase !== 'block-active' || state.isPaused || state.swapAlternatives || state.weightLogPending) return state;
  if (!block || block.done || block.completedSets >= block.targetSets) return state;

  const timed = typeof block.targetReps === 'string';
  const targetReps = typeof block.targetReps === 'number' ? block.targetReps : durationSeconds(block.targetReps);
  const completedReps = Math.min(targetReps, Math.round(completedRepsInput));
  if (!Number.isFinite(completedReps) || completedReps <= 0) return state;
  const newCompletedSets = block.completedSets + 1;
  const amount = (timed ? block.completedSeconds ?? 0 : block.completedReps) + completedReps;
  const main = (state.templateBlocks[state.currentBlockIndex]?.phase ?? 'main') === 'main';
  const setXp = main && completedReps === targetReps ? BASE_XP_PER_SET : 0;
  const isDone = newCompletedSets >= block.targetSets;
  const updatedBlocks = state.blocks.map((entry, index) =>
    index === state.currentBlockIndex
      ? {
          ...entry,
          completedSets: newCompletedSets,
          completedReps: timed ? 0 : amount,
          completedSeconds: timed ? amount : 0,
          setAmounts: [...(block.setAmounts ?? []), completedReps],
          setWeights: [...(block.setWeights ?? Array(block.completedSets).fill(null)), null],
          done: isDone && amount === targetReps * block.targetSets,
        }
      : entry,
  );

  return {
    ...state,
    blocks: updatedBlocks,
    reps: state.reps + (timed ? 0 : completedReps),
    timedSeconds: 0,
    timerRunning: false,
    xpEarned: state.xpEarned + setXp,
    blockXpEarned: state.blockXpEarned + setXp,
    currentSetIndex: isDone ? 0 : state.currentSetIndex + 1,
    restSecondsRemaining: isDone ? 0 : block.restSeconds,
    weightLogPending: isWeightedExerciseName(block.exerciseName) && completedReps > 0,
    phase: isDone ? 'block-complete' : 'resting',
    lastSetRecordedReps: completedReps,
    lastSetTargetReps: targetReps,
    lastSetXpEarned: setXp,
    lastSetWasPartial: completedReps < targetReps,
  };
}

function tickTimedSet(s: SessionV3State): SessionV3State {
  if (!s.timerRunning || s.phase !== 'block-active' || s.isPaused || s.swapAlternatives) return s;
  const target = s.blocks[s.currentBlockIndex]?.targetReps;
  if (typeof target !== 'string') return s;
  const seconds = (s.timedSeconds ?? 0) + 1;
  return seconds >= durationSeconds(target) ? applySetCompletion(s, seconds) : { ...s, timedSeconds: seconds };
}

export const useSessionStore = create<SessionStoreState>()((set) => ({
  session: null,
  sessionV3: null,
  selectedArchetype: null,
  selectedFocus: null,
  rememberedFocusByArchetype: readFocusMemory(),

  startSession: (missionId, missionTitle) =>
    set({
      session: {
        missionId,
        missionTitle,
        startTime: new Date().toISOString(),
        reps: 0,
        elapsedSeconds: 0,
        isActive: true,
      },
    }),

  startSessionV3: (missionId, template) => {
    const blocks: SessionBlockState[] = template.blocks.map((b, i) => ({
      blockIndex: i,
      exerciseName: b.exerciseName,
      targetSets: b.sets,
      targetReps: b.reps,
      completedSets: 0,
      completedReps: 0, completedSeconds: 0, setAmounts: [], restTaken: [],
      restSeconds: b.restSeconds,
      done: false,
    }));
    set({
      session: null,
      sessionV3: {
        missionId,
        missionTitle: template.label,
        startTime: new Date().toISOString(),
        reps: 0,
        elapsedSeconds: 0,
        isActive: true,
        equipment: template.equipment,
        workoutType: template.workoutType,
        tier: template.tier,
        blocks,
        currentBlockIndex: 0,
        totalBlocks: template.blocks.length,
        phase: 'pre-session',
        currentSetIndex: 0,
        restSecondsRemaining: 0,
        xpEarned: 0,
        blockXpEarned: 0,
        isPaused: false,
        difficultyFeedback: [],
        templateBlocks: template.blocks,
        prescribedBlocks: template.blocks,
        focusTarget: template.focusTarget,
        pauseStartedAt: null,
        totalPauseDurationSeconds: 0,
        pauseCount: 0,
        swapAlternatives: null,
        weightLogPending: false,
        lastSetRecordedReps: 0,
        lastSetTargetReps: null,
        lastSetXpEarned: 0,
        lastSetWasPartial: false,
      },
      selectedArchetype: template.focusTarget?.archetype ?? null,
      selectedFocus: template.focusTarget?.label ?? null,
    });
  },

  setPhase: (phase) =>
    set((state) => {
      const s = state.sessionV3;
      if (!s || s.weightLogPending) return state;
      if (phase === 'summary' && (s.phase === 'block-complete' || s.phase === 'end-early')) {
        const measured = s.phase === 'end-early' && s.timedSeconds && typeof s.blocks[s.currentBlockIndex]?.targetReps === 'string'
          ? applySetCompletion({ ...s, phase: 'block-active', isPaused: false }, s.timedSeconds)
          : s;
        return { sessionV3: { ...measured, phase, timerRunning: false, weightLogPending: false,
          totalPauseDurationSeconds: pauseSeconds(s), isPaused: false, pauseStartedAt: null } };
      }
      if ((phase === 'block-active' && s.phase === 'pre-session') ||
          (phase === 'end-early' && s.phase === 'paused')) return { sessionV3: { ...s, phase } };
      return state;
    }),

  completeSet: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      const s = state.sessionV3;
      const block = s.blocks[s.currentBlockIndex];
      if (!block) return state;
      if (typeof block.targetReps !== 'number') return state;
      return { sessionV3: applySetCompletion(s, block.targetReps) };
    }),

  completePartialSet: (completedReps) =>
    set((state) => {
      if (!state.sessionV3) return state;
      const s=state.sessionV3;
      const target = s.blocks[s.currentBlockIndex]?.targetReps;
      if (typeof target !== 'number' || !Number.isInteger(completedReps) || completedReps >= target) return state;
      return { sessionV3: applySetCompletion(s, completedReps) };
    }),

  setDifficultyFeedback: (fb) =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, difficultyFeedback: [...state.sessionV3.difficultyFeedback, fb] } };
    }),

  // Advance elapsed time and the active counter in one checkpoint.
  tickWorkout: () => set(state => {
    const s = state.sessionV3;
    if (!s || s.isPaused || s.swapAlternatives || (s.phase !== 'resting' && s.phase !== 'block-active')) return state;
    if (s.phase === 'resting' && s.restSecondsRemaining <= 0) return state;
    const next = { ...s, elapsedSeconds: s.elapsedSeconds + 1 };
    if (s.phase === 'block-active') return { sessionV3: tickTimedSet(next) };
    if (s.restSecondsRemaining > 0) {
      next.restSecondsRemaining -= 1;
      next.blocks = s.blocks.map((block, index) => {
        if (index !== s.currentBlockIndex || !block.completedSets) return block;
        const restTaken = [...(block.restTaken ?? [])];
        while (restTaken.length < block.completedSets) restTaken.push(0);
        const i = block.completedSets - 1;
        restTaken[i] = Math.min(block.restSeconds, restTaken[i] + 1);
        return { ...block, restTaken };
      });
    }
    return { sessionV3: next };
  }),

  addRest: () => set(state=>state.sessionV3?.phase==='resting' ? {
    sessionV3:{...state.sessionV3,restSecondsRemaining:state.sessionV3.restSecondsRemaining+30},
  } : state),
  skipRest: () =>
    set((state) => {
      if (state.sessionV3?.phase !== 'resting' || state.sessionV3.weightLogPending) return state;
      return { sessionV3: { ...state.sessionV3, restSecondsRemaining: 0, phase: 'block-active' } };
    }),

  setTimerRunning: (running) => set(state => {
    const s=state.sessionV3;
    if (!s || (running && (s.swapAlternatives || s.weightLogPending || s.phase!=='block-active' || typeof s.blocks[s.currentBlockIndex]?.targetReps!=='string'))) return state;
    return { sessionV3:{...s,timerRunning:running} };
  }),

  finishTimedSet: () => set(state => {
    const s=state.sessionV3;
    if (!s || s.phase!=='block-active' || typeof s.blocks[s.currentBlockIndex]?.targetReps!=='string') return state;
    return {sessionV3:applySetCompletion(s,s.timedSeconds??0)};
  }),

  advanceBlock: (restrictedIndex) =>
    set((state) => {
      const finalized = state.sessionV3;
      if (!finalized) return state;
      if (restrictedIndex == null) {
        if (finalized.phase !== 'block-complete' || finalized.weightLogPending) return state;
      } else if (restrictedIndex !== finalized.currentBlockIndex ||
        !['paused', 'resting', 'block-active'].includes(finalized.phase)) return state;
      const next = finalized.currentBlockIndex + 1;
      const isSessionDone = next >= finalized.totalBlocks;
      return {
        sessionV3: {
          ...finalized,
          totalPauseDurationSeconds: pauseSeconds(finalized),
          currentBlockIndex: next,
          timedSeconds: 0, timerRunning: false,
          swapAlternatives: null, isPaused: false, pauseStartedAt: null,
          currentSetIndex: 0,
          restSecondsRemaining: 0,
          blockXpEarned: 0,
          weightLogPending: false,
          phase: isSessionDone ? 'summary' : 'block-active',
        },
      };
    }),

  pauseSession: () =>
    set((state) => {
      if (state.sessionV3?.phase !== 'block-active' || state.sessionV3.swapAlternatives) return state;
      return {
        sessionV3: {
          ...state.sessionV3,
          isPaused: true, timerRunning: false,
          phase: 'paused',
          pauseStartedAt: new Date().toISOString(),
          pauseCount: state.sessionV3.pauseCount + 1,
        },
      };
    }),

  resumeSession: () =>
    set((state) => {
      if (!state.sessionV3?.isPaused) return state;
      return {
        sessionV3: {
          ...state.sessionV3,
          isPaused: false,
          phase: 'block-active',
          pauseStartedAt: null,
          totalPauseDurationSeconds: pauseSeconds(state.sessionV3),
        },
      };
    }),

  openSwapAlternatives: (alternatives) =>
    set((state) => {
      const s = state.sessionV3;
      if (s?.phase !== 'block-active' || s.timerRunning || s.timedSeconds || s.blocks[s.currentBlockIndex]?.completedSets) return state;
      return { sessionV3: { ...s, swapAlternatives: alternatives } };
    }),

  confirmSwap: (alternative) =>
    set((state) => {
      if (state.sessionV3?.phase !== 'block-active' || !state.sessionV3.swapAlternatives?.some(b =>
        b.exerciseName === alternative.exerciseName && b.sets === alternative.sets &&
        b.reps === alternative.reps && b.restSeconds === alternative.restSeconds)) return state;
      const idx = state.sessionV3.currentBlockIndex;
      if (state.sessionV3.blocks[idx]?.completedSets || state.sessionV3.timedSeconds || state.sessionV3.timerRunning) return state;
      const updatedBlocks = state.sessionV3.blocks.map((b, i) =>
        i === idx
          ? {
              ...b,
              exerciseName: alternative.exerciseName,
              targetReps: alternative.reps,
              restSeconds: alternative.restSeconds,
            }
          : b
      );
      const updatedTemplate = state.sessionV3.templateBlocks.map((b, i) =>
        i === idx ? { ...alternative, phase:b.phase } : b
      );
      return {
        sessionV3: {
          ...state.sessionV3,
          blocks: updatedBlocks,
          templateBlocks: updatedTemplate,
          swapAlternatives: null,
        },
      };
    }),

  cancelSwap: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, swapAlternatives: null } };
    }),

  dismissWeightLog: (kg) =>
    set((state) => {
      const session = state.sessionV3;
      if (!session?.weightLogPending) return state;
      if (kg != null && (!Number.isFinite(kg) || kg < 0 || kg > 9999)) return state;
      const blocks = session.blocks.map((block, i) => {
        if (kg == null || i !== session.currentBlockIndex || !block.completedSets) return block;
        const setWeights = [...(block.setWeights ?? Array(block.completedSets).fill(null))];
        setWeights[block.completedSets - 1] = kg;
        return { ...block, setWeights };
      });
      return { sessionV3: { ...session, blocks, weightLogPending: false } };
    }),

  setFocusSelection: (target, remember = true) =>
    set((state) => {
      const remembered = remember ? rememberFocusSelection(target) : state.rememberedFocusByArchetype;
      return {
        selectedArchetype: target.archetype,
        selectedFocus: target.label,
        rememberedFocusByArchetype: remembered,
      };
    }),

  syncRememberedFocusFromStorage: () =>
    set(() => ({
      rememberedFocusByArchetype: readFocusMemory(),
    })),

  clearFocusSelection: () =>
    set({ selectedArchetype: null, selectedFocus: null }),

  updateSession: (update) =>
    set((state) => ({
      session: state.session ? { ...state.session, ...update } : null,
    })),

  endSession: () => set({ session: null, sessionV3: null }),
}));
