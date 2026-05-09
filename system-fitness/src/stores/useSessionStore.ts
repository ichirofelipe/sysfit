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

type SessionPhase = 'pre-session' | 'block-active' | 'resting' | 'block-complete' | 'mid-message' | 'paused' | 'end-early' | 'summary';

type DifficultyFeedback = 'too-easy' | 'just-right' | 'too-hard';

export interface SessionV3State extends SessionState {
  workoutType: WorkoutType;
  tier: ExperienceTier;
  blocks: SessionBlockState[];
  currentBlockIndex: number;
  totalBlocks: number;
  phase: SessionPhase;
  currentSetIndex: number;
  restSecondsRemaining: number;
  xpEarned: number;
  blockXpEarned: number;
  isPaused: boolean;
  difficultyFeedback: DifficultyFeedback[];
  templateBlocks: SessionTemplate['blocks'];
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
  startRest: () => void;
  tickRest: () => void;
  skipRest: () => void;
  completeBlock: (blockIndex: number) => void;
  advanceBlock: () => void;
  tickElapsed: () => void;
  pauseSession: () => void;
  resumeSession: () => void;
  /** Show 2–3 swap alternatives for the current block */
  openSwapAlternatives: (alternatives: SessionBlock[]) => void;
  /** Swap the current block's exercise with the chosen alternative, hide panel */
  confirmSwap: (alternative: SessionBlock) => void;
  /** Cancel the swap panel without changing exercise */
  cancelSwap: () => void;
  /** Dismiss the weight-log prompt */
  dismissWeightLog: () => void;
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

function finalizeBlockIfComplete(state: SessionV3State): SessionV3State {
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

function applySetCompletion(state: SessionV3State, completedRepsInput: number): SessionV3State {
  const block = state.blocks[state.currentBlockIndex];
  if (!block) return state;

  const targetReps = typeof block.targetReps === 'number' ? block.targetReps : 10;
  const completedReps = Math.max(0, Math.min(targetReps, Math.round(completedRepsInput)));
  const newCompletedSets = block.completedSets + 1;
  const newCompletedReps = block.completedReps + completedReps;
  const repCompletionRatio = targetReps > 0 ? completedReps / targetReps : 1;
  const setXp = Math.max(0, Math.round(BASE_XP_PER_SET * repCompletionRatio));
  const isDone = newCompletedSets >= block.targetSets;
  const updatedBlocks = state.blocks.map((entry, index) =>
    index === state.currentBlockIndex
      ? {
          ...entry,
          completedSets: newCompletedSets,
          completedReps: newCompletedReps,
          done: isDone,
        }
      : entry,
  );

  return {
    ...state,
    blocks: updatedBlocks,
    reps: state.reps + completedReps,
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
      completedReps: 0,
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
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, phase } };
    }),

  completeSet: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      const s = state.sessionV3;
      const block = s.blocks[s.currentBlockIndex];
      if (!block) return state;
      const targetReps = typeof block.targetReps === 'number' ? block.targetReps : 10;
      return { sessionV3: applySetCompletion(s, targetReps) };
    }),

  completePartialSet: (completedReps) =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: applySetCompletion(state.sessionV3, completedReps) };
    }),

  setDifficultyFeedback: (fb) =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, difficultyFeedback: [...state.sessionV3.difficultyFeedback, fb] } };
    }),

  startRest: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      const block = state.sessionV3.blocks[state.sessionV3.currentBlockIndex];
      return {
        sessionV3: {
          ...state.sessionV3,
          phase: 'resting',
          restSecondsRemaining: block?.restSeconds ?? 60,
        },
      };
    }),

  tickRest: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      const next = state.sessionV3.restSecondsRemaining - 1;
      return { sessionV3: { ...state.sessionV3, restSecondsRemaining: Math.max(0, next) } };
    }),

  skipRest: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, restSecondsRemaining: 0, phase: 'block-active' } };
    }),

  completeBlock: (blockIndex) =>
    set((state) => {
      if (!state.sessionV3) return state;
      const blocks = state.sessionV3.blocks.map((b, i) =>
        i === blockIndex ? { ...b, done: true, completedSets: b.targetSets } : b
      );
      return { sessionV3: { ...state.sessionV3, blocks, phase: 'block-complete' } };
    }),

  advanceBlock: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      const finalized = finalizeBlockIfComplete(state.sessionV3);
      const next = finalized.currentBlockIndex + 1;
      const isSessionDone = next >= finalized.totalBlocks;
      // Show mid-session message at halfway point
      const showMidMessage = !isSessionDone && next === Math.floor(finalized.totalBlocks / 2);
      return {
        sessionV3: {
          ...finalized,
          currentBlockIndex: next,
          currentSetIndex: 0,
          restSecondsRemaining: 0,
          blockXpEarned: 0,
          weightLogPending: false,
          phase: isSessionDone ? 'summary' : showMidMessage ? 'mid-message' : 'block-active',
        },
      };
    }),

  tickElapsed: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, elapsedSeconds: state.sessionV3.elapsedSeconds + 1 } };
    }),

  pauseSession: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      return {
        sessionV3: {
          ...state.sessionV3,
          isPaused: true,
          phase: 'paused',
          pauseStartedAt: new Date().toISOString(),
          pauseCount: state.sessionV3.pauseCount + 1,
        },
      };
    }),

  resumeSession: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      // Accumulate pause duration
      let additionalPause = 0;
      if (state.sessionV3.pauseStartedAt) {
        additionalPause = Math.round(
          (Date.now() - new Date(state.sessionV3.pauseStartedAt).getTime()) / 1000
        );
      }
      return {
        sessionV3: {
          ...state.sessionV3,
          isPaused: false,
          phase: 'block-active',
          pauseStartedAt: null,
          totalPauseDurationSeconds: state.sessionV3.totalPauseDurationSeconds + additionalPause,
        },
      };
    }),

  openSwapAlternatives: (alternatives) =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, swapAlternatives: alternatives } };
    }),

  confirmSwap: (alternative) =>
    set((state) => {
      if (!state.sessionV3) return state;
      const idx = state.sessionV3.currentBlockIndex;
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
        i === idx ? { ...b, ...alternative } : b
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

  dismissWeightLog: () =>
    set((state) => {
      if (!state.sessionV3) return state;
      return { sessionV3: { ...state.sessionV3, weightLogPending: false } };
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
