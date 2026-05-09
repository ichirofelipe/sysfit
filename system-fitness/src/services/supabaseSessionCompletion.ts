import type { TrainingAdaptationProfile } from '../domain/types';
import type { SQSComponents } from '../lib/formulas';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import type { SessionV3State } from '../stores/useSessionStore';
import type { FeedbackState, PersistedFatigue, PersistedProgression } from './sessionPersistence';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

export interface FinalizeSupabaseSessionInput {
  userId: string;
  session: SessionV3State;
  sqs: number;
  sqsComponents: SQSComponents;
  awardedXp: number;
  completionRatio: number;
  progression: PersistedProgression;
  fatigue: PersistedFatigue;
  adaptation: TrainingAdaptationProfile;
  feedbackState: FeedbackState;
}

export interface FinalizeSupabaseSessionResult {
  sessionRunId: string | null;
  prevLevel: number;
  newLevel: number;
  leveledUp: boolean;
  awardedXp: number;
  completionRatio: number;
}

function serializeSessionBlocks(session: SessionV3State) {
  return session.blocks.map((block, index) => ({
    blockIndex: block.blockIndex,
    exerciseName: block.exerciseName,
    phase: session.templateBlocks[index]?.phase ?? null,
    targetSets: block.targetSets,
    targetReps: String(block.targetReps),
    completedSets: block.completedSets,
    completedReps: block.completedReps,
    restSeconds: block.restSeconds,
    done: block.done,
  }));
}

export async function finalizeSupabaseSessionRun(
  input: FinalizeSupabaseSessionInput,
): Promise<FinalizeSupabaseSessionResult> {
  if (!isSupabaseConfigured()) {
    return {
      sessionRunId: null,
      prevLevel: input.progression.level,
      newLevel: input.progression.level,
      leveledUp: false,
      awardedXp: input.awardedXp,
      completionRatio: input.completionRatio,
    };
  }

  const supabase = getSupabaseBrowserClient();
  const payload = {
    session: {
      missionId: input.session.missionId,
      missionTitle: input.session.missionTitle,
      workoutType: input.session.workoutType,
      tier: input.session.tier,
      focusArchetype: input.session.focusTarget?.archetype ?? null,
      focusLabel: input.session.focusTarget?.label ?? null,
      elapsedSeconds: input.session.elapsedSeconds,
      pauseSeconds: input.session.totalPauseDurationSeconds,
      pauseCount: input.session.pauseCount,
      sqs: input.sqs,
      sqsComponents: input.sqsComponents,
      baseXp: input.session.xpEarned,
      awardedXp: input.awardedXp,
      completionRatio: input.completionRatio,
      blocksDone: input.session.blocks.filter((block) => block.done).length,
      totalBlocks: input.session.totalBlocks,
    },
    progression: input.progression,
    fatigue: input.fatigue,
    adaptation: input.adaptation,
    feedback: input.session.difficultyFeedback,
    feedbackState: input.feedbackState,
    blocks: serializeSessionBlocks(input.session),
  };

  const { data, error } = await supabase.rpc('finalize_session_run', { payload });

  if (error) {
    throw new Error(error.message);
  }

  await syncSupabasePlayerCompatibilityState(input.userId);

  const result = (data ?? {}) as Partial<FinalizeSupabaseSessionResult>;
  return {
    sessionRunId: result.sessionRunId ?? null,
    prevLevel: result.prevLevel ?? input.progression.level,
    newLevel: result.newLevel ?? input.progression.level,
    leveledUp: result.leveledUp ?? false,
    awardedXp: result.awardedXp ?? input.awardedXp,
    completionRatio: result.completionRatio ?? input.completionRatio,
  };
}
