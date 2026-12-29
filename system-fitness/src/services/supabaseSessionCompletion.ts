import { writeRecentExercises } from './sessionPersistence';
import type { StatBlock } from '../domain/types';
import { scoredRest, type SQSComponents } from '../lib/formulas';
import { deriveSessionStatEmphasis } from '../lib/sessionStatFocus';
import { getSupabaseBrowserClient, localDemo } from '../lib/supabase';
import type { SessionV3State } from '../stores/useSessionStore';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

export interface SessionReceipt {
  sessionRunId: string;
  refreshPending?: boolean;
  sqs?: number;
  sqsComponents?: SQSComponents;
  prevLevel: number;
  newLevel: number;
  leveledUp: boolean;
  awardedXp: number;
  completionRatio: number;
  awardedCoins: number;
  missionXp: number;
  skillXp: number;
  gearXp?: number;
  gearGold?: number;
  trainingPaid?:boolean;
  statDeltas: StatBlock;
  missionProgress: number | null;
  weeklyMission?:string;
  weeklyUnits?:number;
  weeklyRepeat?:boolean;
  loadPoints?:number;
  mainSets?:number;
  baseXp?:number;
  statProgress?:StatBlock;
  examPassed: boolean;
}

function serializeSessionBlocks(session: SessionV3State) {
  const measured = session.blocks.every(block => block.restTaken != null);
  return session.blocks.map((block, index) => ({
    blockIndex: block.blockIndex,
    exerciseName: block.exerciseName,
    phase: session.templateBlocks[index]?.phase ?? 'main',
    targetSets: block.targetSets,
    targetReps: String(block.targetReps),
    completedSets: block.completedSets,
    completedReps: block.completedReps,
    completedSeconds: block.completedSeconds ?? 0,
    setAmounts: block.setAmounts ?? [],
    restTaken: measured ? scoredRest(block) : undefined,
    setWeights: block.setWeights ?? Array(block.completedSets).fill(null),
    restSeconds: block.restSeconds,
    done: block.done,
  }));
}

function trainingHeader(session:SessionV3State) {
  const focus=deriveSessionStatEmphasis(session.workoutType,session.focusTarget);
  return {
    clientRunId:session.startTime, missionId:session.missionId, workoutType:session.workoutType, tier:session.tier,
    primaryStat:focus.primary, secondaryStat:focus.secondary, disciplineFocus:focus.discipline,
  };
}

export async function registerTraining(userId:string,session:SessionV3State) {
  const db=getSupabaseBrowserClient();
  const {data:auth}=await db.auth.getSession();
  if(auth.session?.user.id!==userId)throw new Error('Sign in again to start this workout.');
  const payload={
    session:trainingHeader(session), equipment:session.equipment??[],
    blocks:session.templateBlocks.map((b,blockIndex)=>({
      blockIndex, exerciseName:b.exerciseName, phase:b.phase??'main',
      targetSets:b.sets, targetReps:String(b.reps), restSeconds:b.restSeconds,
    })),
  };
  const {data,error}=await db.rpc('begin_training',{payload});
  if(localDemo && error?.message.includes('unavailable in the local demo')){
    throw new Error('This demo predates workout registration. Restarting the demo loads the new rules and resets demo progress.');
  }
  if(error || data!==true)throw new Error(error?.message??'Could not confirm training targets. Check your connection.');
}

export async function finalizeSupabaseSessionRun(input: {
  userId: string;
  session: SessionV3State;
  sqs: number;
  sqsComponents: SQSComponents;
}): Promise<SessionReceipt> {
  const { session } = input;
  const payload = {
    session: {
      ...trainingHeader(session),
      missionTitle: session.missionTitle,
      focusArchetype: session.focusTarget?.archetype ?? null,
      focusLabel: session.focusTarget?.label ?? null,
      elapsedSeconds: session.elapsedSeconds,
      pauseSeconds: session.totalPauseDurationSeconds,
      pauseCount: session.pauseCount,
      sqs: input.sqs,
      sqsComponents: input.sqsComponents,
      baseXp: session.xpEarned,
    },
    feedback: session.difficultyFeedback,
    blocks: serializeSessionBlocks(session),
  };
  const db=getSupabaseBrowserClient();
  const {data:auth}=await db.auth.getSession();
  if(auth.session?.user.id!==input.userId)throw new Error('Sign back into the original hunter account to save this workout.');
  const { data, error } = await db.rpc('finalize_session_run', { payload });
  if (error) throw new Error(error.message);
  const receipt = data as SessionReceipt;
  if (!receipt?.sessionRunId || typeof receipt.awardedCoins !== 'number') {
    throw new Error('Session receipt unavailable. Check that the gameplay migration is installed.');
  }
  // The write has committed. Refreshing the local profile is independently retryable.
  try {
    await syncSupabasePlayerCompatibilityState(input.userId);
  } catch {
    return { ...receipt, refreshPending:true };
  }
  const completed = session.blocks.filter((b,i)=>b.done && (session.templateBlocks[i]?.phase ?? 'main') === 'main');
  if (completed.length) writeRecentExercises(completed.map(b=>b.exerciseName));
  return receipt;
}

export async function recordSessionEffort(runId: string, effort: number) {
  const db=getSupabaseBrowserClient();
  const {data:{session}}=await db.auth.getSession();
  if(!session) throw new Error('Sign back in to rate this session.');
  const { error } = await db.rpc('record_session_effort', { run_id: runId, effort });
  if (error) throw new Error(error.message);
  await syncSupabasePlayerCompatibilityState(session.user.id);
}
