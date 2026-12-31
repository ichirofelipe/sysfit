import { ReturnProtocolScreen } from '../screens/fatigue/ReturnProtocolScreen';
import { services } from '../services';
import { returnTraining } from '../services/returnTraining';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ActiveSessionScreen } from '../screens/session/ActiveSessionScreen';
import { SessionSummaryScreen } from '../screens/session/SessionSummaryScreen';
import { workoutArt } from '../lib/workoutArt';
import { ExercisePostureCard, ExercisePreview } from '../components/ExercisePostureCard/ExercisePostureCard';
import { exerciseNames, lookupExerciseMedia, lookupExercisePosePreviewAsset } from '../lib/exerciseMedia';
import { buildFocusTarget, SESSION_ARCHETYPES } from '../lib/sessionFocus';
import { useSessionStore, type SessionV3State } from '../stores/useSessionStore';
import { useAuthStore } from '../stores/useAuthStore';
import { hasPendingWorkout, trackTraining, resumeTraining } from '../services/checkpoint';
import * as completion from '../services/supabaseSessionCompletion';
import { HRMonitor } from '../components/HRMonitor/HRMonitor';
import { normalizeMissionLoadoutItemIds } from '../lib/equipmentCatalog';
import { readRecentExercises, writeRecentExercises, appendSessionLocation, getLocalMissionWeekKey, hydrateLocalCompatibilityState, readProgression, logWeightForExercise } from '../services/sessionPersistence';
import type { SessionTemplate } from '../domain/types';

function renderWithRouter(path: string, element: ReactElement, state?: unknown) {
  const router = createMemoryRouter(
    [{ path, element }],
    { initialEntries: [{ pathname: path.replace(':missionId', 'daily-prescribed-session'), state }] },
  );
  return render(<RouterProvider router={router} />);
}

function createTemplate(
  tier: SessionTemplate['tier'],
  focusTarget?: SessionTemplate['focusTarget'],
): SessionTemplate {
  return {
    id: `template-${tier}`,
    workoutType: 'upper-body',
    label: 'Upper body strength',
    description: 'Session test template',
    estimatedMinutes: 30,
    equipment: ['bodyweight'],
    tier,
    rpeRange: [5, 7],
    blocks: [
      { exerciseName: 'Push-ups', sets: 3, reps: 10, restSeconds: 60 },
      { exerciseName: 'Dumbbell rows', sets: 3, reps: 10, restSeconds: 60 },
    ],
    focusTarget,
  };
}

function createCardioTemplate(
  tier: SessionTemplate['tier'],
  focusTarget?: SessionTemplate['focusTarget'],
): SessionTemplate {
  return {
    id: `cardio-template-${tier}`,
    workoutType: 'cardio-endurance',
    label: 'Cardio endurance',
    description: 'Cardio session template',
    estimatedMinutes: 24,
    equipment: ['bodyweight'],
    tier,
    rpeRange: [5, 7],
    blocks: [
      { exerciseName: 'Brisk walk', sets: 1, reps: '2 min', restSeconds: 0 },
      { exerciseName: 'Run intervals', sets: 3, reps: '45s', restSeconds: 60 },
    ],
    focusTarget,
  };
}

function createWeightedTemplate(): SessionTemplate {
  return {
    id: 'template-weighted',
    workoutType: 'upper-body',
    label: 'Weighted upper body',
    description: 'Weighted session template',
    estimatedMinutes: 24,
    equipment: ['dumbbells'],
    tier: 'starter',
    rpeRange: [6, 7],
    blocks: [
      { exerciseName: 'Dumbbell rows', sets: 3, reps: 10, restSeconds: 75 },
      { exerciseName: 'Push-ups', sets: 2, reps: 12, restSeconds: 60 },
    ],
  };
}

function createSummaryState(): SessionV3State {
  return {
    missionId: 'daily-prescribed-session',
    missionTitle: 'Upper body strength',
    startTime: new Date().toISOString(),
    reps: 0,
    elapsedSeconds: 1240,
    isActive: false,
    workoutType: 'upper-body',
    tier: 'starter',
    blocks: [
      {
        blockIndex: 0,
        exerciseName: 'Push-ups',
        targetSets: 3,
        targetReps: 10,
        completedSets: 3,
        completedReps: 30,
        restSeconds: 60,
        done: true,
      },
      {
        blockIndex: 1,
        exerciseName: 'Dumbbell rows',
        targetSets: 3,
        targetReps: 10,
        completedSets: 3,
        completedReps: 30,
        restSeconds: 60,
        done: true,
      },
    ],
    currentBlockIndex: 1,
    totalBlocks: 2,
    phase: 'summary',
    currentSetIndex: 0,
    restSecondsRemaining: 0,
    xpEarned: 180,
    blockXpEarned: 0,
    isPaused: false,
    difficultyFeedback: ['just-right', 'just-right', 'too-hard'],
    templateBlocks: [
      { exerciseName: 'Push-ups', sets: 3, reps: 10, restSeconds: 60 },
      { exerciseName: 'Dumbbell rows', sets: 3, reps: 10, restSeconds: 60 },
    ],
    focusTarget: buildFocusTarget('upper-body', 'back-biceps'),
    pauseStartedAt: null,
    totalPauseDurationSeconds: 1200,
    pauseCount: 2,
    swapAlternatives: null,
    weightLogPending: false,
    computedSqs: 60,
    sqsComponents: {
      blockScore: 40,
      diffScore: 17,
      formScore: 14,
      restScore: 12,
      pauseCapped: true,
      restComplianceRatio: 0.8,
    },
  };
}

describe('Session UI regressions', () => {
  beforeEach(() => {
    useSessionStore.getState().endSession();
    try {
      localStorage.clear();
    } catch {
      // no-op in test env
    }
  });

  it('keeps the timer stopped until registration succeeds and retries with the same workout',async()=>{
    const auth=useAuthStore.getState();
    auth.setUser({id:'hunter'} as Parameters<typeof auth.setUser>[0]);
    vi.stubEnv('VITE_SUPABASE_URL','http://127.0.0.1');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY','test');
    const start=vi.spyOn(completion,'registerTraining').mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(undefined);
    try{
      renderWithRouter('/session/:missionId',<ActiveSessionScreen/>,{template:createTemplate('starter'),reviewed:true});
      expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
      expect(useSessionStore.getState().sessionV3?.phase).toBe('pre-session');
      fireEvent.click(screen.getByRole('button',{name:'Retry'}));
      await waitFor(()=>expect(useSessionStore.getState().sessionV3?.phase).toBe('block-active'));
      expect(start).toHaveBeenCalledTimes(2);
      expect(start.mock.calls[1][1].startTime).toBe(start.mock.calls[0][1].startTime);
    }finally{start.mockRestore();auth.clearUser();vi.unstubAllEnvs();}
  });

  it('recovers a finished workout after a lost response, retries on reconnect and clears the saved copy',async()=>{
    const store=useSessionStore.getState;
    const auth=useAuthStore.getState();
    auth.setUser({id:'retry-hunter'} as Parameters<typeof auth.setUser>[0]);
    const save=vi.spyOn(completion,'finalizeSupabaseSessionRun')
      .mockRejectedValueOnce(new Error('Offline'))
      .mockRejectedValueOnce(new Error('Still offline'))
      .mockResolvedValue({sessionRunId:'saved',completionRatio:1,leveledUp:false} as completion.SessionReceipt);
    const stop=trackTraining('retry-hunter');
    const open=()=>render(<RouterProvider router={createMemoryRouter([
      {path:'/session/:missionId',element:<ActiveSessionScreen/>},
      {path:'/session/complete',element:<h1>Receipt confirmed</h1>},
    ],{initialEntries:['/session/general-training']})}/>);
    try{
      store().startSessionV3('general-training',{...createTemplate('starter'),blocks:[{exerciseName:'Push-ups',sets:1,reps:10,restSeconds:0}]});
      store().setPhase('block-active');
      store().completeSet();
      const id=store().sessionV3!.startTime;
      const first=open();
      fireEvent.click(screen.getByRole('button',{name:'View summary'}));
      await screen.findByText(/Save unconfirmed/);
      expect(screen.queryByText('Resume session')).toBeNull();
      expect(hasPendingWorkout('retry-hunter',id)).toBe(true);
      first.unmount();
      store().endSession();
      resumeTraining('another-hunter');
      expect(store().sessionV3).toBeNull();
      resumeTraining('retry-hunter');
      expect(store().sessionV3?.phase).toBe('summary');
      open();
      await screen.findByText(/Still offline/);
      fireEvent(window,new Event('online'));
      await screen.findByText('Receipt confirmed');
      expect(hasPendingWorkout('retry-hunter',id)).toBe(false);
      expect(store().sessionV3).toBeNull();
      expect(save).toHaveBeenCalledTimes(3);
      for(const [payload] of save.mock.calls)expect(payload).toEqual(save.mock.calls[0][0]);
    }finally{stop();save.mockRestore();auth.clearUser();}
  });

  it('opens a real return workout with restricted moves removed and handles a recent return',async()=>{
    const auth=useAuthStore.getState();
    auth.setUser({id:'return-hunter'} as Parameters<typeof auth.setUser>[0]);
    const start=vi.spyOn(completion,'registerTraining').mockResolvedValue(undefined);
    const last=new Date(Date.now()-5*86400000).toISOString();
    const protocol=vi.spyOn(services.fatigue,'getReturnProtocol').mockResolvedValueOnce(null)
      .mockImplementation(async()=>returnTraining(last));
    try {
      const first=renderWithRouter('/fatigue/return',<ReturnProtocolScreen/>);
      expect(await screen.findByRole('link',{name:'View training plan'})).toHaveAttribute('href','/missions');
      first.unmount();
      localStorage.setItem('sysfit-injury-restrictions',JSON.stringify([{area:'lower-body',reportedAt:new Date().toISOString()}]));
      const router=createMemoryRouter([{path:'/fatigue/return',element:<ReturnProtocolScreen/>},
        {path:'/session/:missionId',element:<ActiveSessionScreen/>}],{initialEntries:['/fatigue/return']});
      render(<RouterProvider router={router}/>);
      fireEvent.click(await screen.findByRole('link',{name:'Start return workout'}));
      await waitFor(()=>expect(useSessionStore.getState().sessionV3?.phase).toBe('block-active'));
      const session=useSessionStore.getState().sessionV3;
      expect(session?.workoutType).toBe('mobility-recovery');
      expect(session?.missionId).toBe('general-training');
      expect(session?.blocks.some(b=>b.exerciseName==='Bodyweight squats')).toBe(false);
      expect(session?.phase).toBe('block-active');
    }finally{start.mockRestore();protocol.mockRestore();auth.clearUser();}
  });

  it('shows guided pace by default for foundation sessions', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createCardioTemplate('foundation'));
    useSessionStore.getState().setPhase('block-active');

    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    expect(await screen.findByText(/Guided pace/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ON' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Guided rep cadence/i)).toBeInTheDocument();
  });

  it('lets higher tiers opt into guided pace without forcing it on', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createCardioTemplate('builder'));
    useSessionStore.getState().setPhase('block-active');

    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    expect(await screen.findByText(/Guided pace is optional for this tier/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'OFF' }));
    expect(screen.getByRole('button', { name: 'ON' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Guided rep cadence/i)).toBeInTheDocument();
  });

  it('keeps guided pace enabled after elapsed time ticks within the same block', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createCardioTemplate('builder'));
    useSessionStore.getState().setPhase('block-active');

    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    fireEvent.click(await screen.findByRole('button', { name: 'OFF' }));
    expect(screen.getByRole('button', { name: 'ON' })).toBeInTheDocument();

    act(() => {
      useSessionStore.getState().tickWorkout();
    });

    expect(screen.getByRole('button', { name: 'ON' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Guided rep cadence/i)).toBeInTheDocument();
  });

  it('ships a landscape WebP for every workout choice', () => {
    const assets = SESSION_ARCHETYPES.map(({id}) => workoutArt(id));
    expect(new Set(assets).size).toBe(6);
    for (const path of assets) {
      const bytes = readFileSync(join(process.cwd(), 'public', path));
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
    }
    expect(lookupExercisePosePreviewAsset('Push-ups')).toBe(workoutArt('upper-body'));
    expect(lookupExercisePosePreviewAsset('Side plank')).not.toBe(workoutArt('core-stability'));
  });

  it('has a dedicated pose for each exercise in the demo full body workout', () => {
    const poses = [
      'World’s greatest stretch', 'Burpees', 'Push-ups', 'Bodyweight squats',
      'Plank', 'Superman holds', 'Mountain climbers', 'Deep breathing',
    ].map(lookupExercisePosePreviewAsset);
    expect(new Set(poses).size).toBe(8);
    for (const path of poses) {
      expect(readFileSync(join(process.cwd(), 'public', path)).toString('ascii', 8, 12)).toBe('WEBP');
    }
  });

  it('opens and closes the enlarged exercise illustration', () => {
    render(<ExercisePreview name="Plank" />);
    fireEvent.click(screen.getByRole('button', { name: 'View Plank illustration' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByAltText('Plank pose')).toHaveAttribute('src', workoutArt('core-stability'));
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ships local artwork for the complete exercise registry and exam aliases', () => {
    for (const name of [...exerciseNames, 'Squats', 'Forearm plank', 'Deep breathing reset', 'Cable rows']) {
      const path = lookupExercisePosePreviewAsset(name);
      expect(path, name).toMatch(/^\/workouts\/[a-z0-9-]+\.webp$/);
      const bytes = readFileSync(join(process.cwd(), 'public', path));
      expect(bytes.toString('ascii', 8, 12), name).toBe('WEBP');
    }
  });

  it('uses the full jump pose in the preview and step sequence', () => {
    const media = lookupExerciseMedia('Jump squats');
    const {container} = render(<ExercisePostureCard media={media} />);
    expect(container.querySelectorAll('img[src="/workouts/jump-squats-full.webp"]')).toHaveLength(2);
  });

  it('shows the training badge and keeps the cues if artwork fails', () => {
    const media = lookupExerciseMedia('Push-ups');
    const { container } = render(<ExercisePostureCard media={{ ...media, primaryMediaType: 'photo', photoAsset: workoutArt('upper-body') }} />);
    fireEvent.error(screen.getByAltText('Push-ups pose'));
    expect(screen.queryByAltText(/Push-ups pose/i)).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText('Illustration unavailable')).toBeInTheDocument();
    expect(screen.getByText(media.coachingCues[0])).toBeInTheDocument();
  });

  it('starts a session route safely from route state when the store is empty', async () => {
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />, { template: createTemplate('starter') });

    expect(await screen.findByRole('button', { name: /Start session/i })).toBeInTheDocument();
    expect(useSessionStore.getState().sessionV3?.missionId).toBe('daily-prescribed-session');
  });

  it('replaces an unstarted preview when a different workout uses the same mission ID', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createTemplate('starter'));
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />, { template: createCardioTemplate('builder') });
    await screen.findByRole('button', { name: /Start session/i });
    expect(useSessionStore.getState().sessionV3?.missionTitle).toBe('Cardio endurance');
  });

  it('clears a stale preview if the new selection has no eligible exercises', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createTemplate('starter'));
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />, { template: { ...createCardioTemplate('builder'), blocks: [] } });
    expect(await screen.findByText(/No main exercises match/)).toBeInTheDocument();
    expect(useSessionStore.getState().sessionV3).toBeNull();
  });

  it('asks before replacing an active workout even when mission IDs match', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createTemplate('starter'));
    useSessionStore.getState().setPhase('block-active');
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />, { template: createCardioTemplate('builder') });
    const discard = await screen.findByRole('button', { name: /Discard unfinished session/i });
    expect(useSessionStore.getState().sessionV3?.missionTitle).toBe('Upper body strength');
    fireEvent.click(discard);
    fireEvent.click(screen.getByRole('button', {name:'Keep workout'}));
    expect(useSessionStore.getState().sessionV3?.phase).toBe('block-active');
    fireEvent.click(discard);
    fireEvent.click(screen.getByRole('button', {name:'Confirm discard'}));
    await screen.findByRole('button', { name: /Start session/i });
    expect(useSessionStore.getState().sessionV3?.missionTitle).toBe('Cardio endurance');
  });

  it('logs a partial set without counting the full prescribed reps', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createTemplate('starter'));
    useSessionStore.getState().setPhase('block-active');

    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    fireEvent.click(await screen.findByRole('button', { name: /Can't finish set/i }));
    expect(screen.getByText(/Log partial set/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save partial set/i }));

    const session = useSessionStore.getState().sessionV3;
    expect(session?.phase).toBe('resting');
    expect(session?.blocks[0].completedSets).toBe(1);
    expect(session?.blocks[0].completedReps).toBeLessThan(10);
    expect(session?.xpEarned).toBeLessThan(28);
    expect(screen.getByText(/Partial effort recorded/i)).toBeInTheDocument();
  });

  it('times a hold in seconds, pauses and completes with no placeholder reps', () => {
    const store=useSessionStore.getState;
    store().startSessionV3('daily-prescribed-session',{...createTemplate('starter'),blocks:[
      {exerciseName:'Plank',sets:1,reps:'30s',restSeconds:0}
    ]});
    store().setPhase('block-active');
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);
    expect(screen.queryByRole('button',{name:'Set done'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Start timer'}));
    act(()=>{for(let i=0;i<10;i++)store().tickWorkout();});
    fireEvent.click(screen.getByRole('button',{name:'Pause timer'}));
    act(()=>{store().tickWorkout();store().completeSet();});
    expect(store().sessionV3?.timedSeconds).toBe(10);
    fireEvent.click(screen.getByRole('button',{name:'Resume timer'}));
    act(()=>{for(let i=0;i<20;i++)store().tickWorkout();});
    expect(screen.getByText(/30 seconds/)).toBeInTheDocument();
    expect(store().sessionV3?.blocks[0]).toMatchObject({done:true,completedSeconds:30,completedReps:0,setAmounts:[30]});
    expect(store().sessionV3?.reps).toBe(0);
  });

  it('rechecks restrictions on resume without carrying a skipped timer into the next block',()=>{
    const store=useSessionStore.getState;
    store().startSessionV3('daily-prescribed-session',{...createTemplate('starter'),blocks:[
      {exerciseName:'Plank',sets:2,reps:'30s',restSeconds:0},
      {exerciseName:'Bodyweight squats',sets:1,reps:8,restSeconds:0},
    ]});
    store().setPhase('block-active');
    store().setTimerRunning(true);
    store().tickWorkout();
    store().pauseSession();
    localStorage.setItem('sysfit-injury-restrictions',JSON.stringify([{area:'core-back',reportedAt:new Date().toISOString()}]));
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);
    fireEvent.click(screen.getByRole('button',{name:'Skip restricted block'}));
    expect(store().sessionV3).toMatchObject({currentBlockIndex:1,timedSeconds:0,timerRunning:false,isPaused:false});
    expect(store().sessionV3?.blocks[0]).toMatchObject({done:false,completedSets:0});
    expect(store().sessionV3?.xpEarned).toBe(0);
  });

  it('does not turn partial work into completion when advancing or changing units',()=>{
    const store=useSessionStore.getState;
    store().startSessionV3('general-training',{...createTemplate('starter'),blocks:[
      {exerciseName:'Push-ups',sets:1,reps:12,restSeconds:0},
      {exerciseName:'Run intervals',sets:1,reps:'30s sprint / 60s walk',restSeconds:0},
    ]});
    store().setPhase('block-active');
    store().completePartialSet(1);
    store().advanceBlock();
    store().setTimerRunning(true);
    for(let i=0;i<40;i++)store().tickWorkout();
    store().finishTimedSet();
    expect(store().sessionV3?.blocks[0]).toMatchObject({done:false,completedReps:1});
    expect(store().sessionV3?.blocks[1]).toMatchObject({done:false,completedSeconds:40,completedReps:0});
    expect(store().sessionV3?.xpEarned).toBe(0);
  });

  it('does not show a prior account’s workout from browser history', () => {
    renderWithRouter('/session/summary', <SessionSummaryScreen />, { userId:'other', summaryV3:createSummaryState() });
    expect(screen.getByText('No session data available.')).toBeInTheDocument();
    expect(screen.queryByText(/Back & biceps/i)).toBeNull();
  });

  it('stops the set clock on visibility change and requires an explicit restart',()=>{
    const store=useSessionStore.getState;
    store().startSessionV3('daily-prescribed-session',{...createTemplate('starter'),blocks:[
      {exerciseName:'Plank',sets:1,reps:'30s',restSeconds:0}
    ]});
    store().setPhase('block-active');
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);
    fireEvent.click(screen.getByRole('button',{name:'Start timer'}));
    act(()=>store().tickWorkout());
    fireEvent(document,new Event('visibilitychange'));
    act(()=>store().tickWorkout());
    expect(store().sessionV3).toMatchObject({timerRunning:false,timedSeconds:1});
    expect(screen.getByRole('button',{name:'Resume timer'})).toBeEnabled();
  });

  it('renders the v5 summary pause cap card and interactive RPE selector', async () => {
    const { container } = renderWithRouter('/session/summary', <SessionSummaryScreen />, { summaryV3: createSummaryState() });

    expect(await screen.findByText(/Pause enforcement/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Back & biceps/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Blocks: 2\/2/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /4Hard/i }));
    expect(screen.getByText(/4 selected/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u00C2\u00C3\u00E2]/);
  });

  it('hides ratings without measured main work and limits partial ratings to difficult efforts',()=>{
    const summary=createSummaryState();
    summary.blocks.forEach(block=>Object.assign(block,{completedReps:0,completedSets:0,done:false}));
    const empty=renderWithRouter('/session/summary',<SessionSummaryScreen/>,{summaryV3:summary});
    expect(screen.queryByRole('button',{name:/1Easy/i})).toBeNull();
    empty.unmount();
    summary.blocks[0].completedReps=2;
    summary.blocks[0].completedSets=1;
    renderWithRouter('/session/summary',<SessionSummaryScreen/>,{summaryV3:summary});
    expect(screen.getByRole('button',{name:/1Easy/i})).toBeDisabled();
    expect(screen.getByRole('button',{name:/5Max/i})).toBeEnabled();
  });

  it('shows the focus badge on the paused screen', async () => {
    useSessionStore.getState().startSessionV3(
      'daily-prescribed-session',
      createTemplate('starter', buildFocusTarget('upper-body', 'shoulders')),
    );
    useSessionStore.getState().setPhase('block-active');
    useSessionStore.getState().pauseSession();

    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    expect(await screen.findByText(/Shoulders/i)).toBeInTheDocument();
    expect(screen.getByText(/Timer paused/i)).toBeInTheDocument();
  });

  it('shows the load metric for weighted movements and keeps session text readable', async () => {
    logWeightForExercise('Dumbbell rows', 14, 3);
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createWeightedTemplate());
    useSessionStore.getState().setPhase('block-active');

    const { container } = renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    expect((await screen.findAllByText('Load')).length).toBe(1);
    expect((await screen.findAllByText('14 kg')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/last logged · set 3/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u00C2\u00C3\u00E2]/);
  });

  it('waits for the hunter to start the next set after a camera-free rest',async()=>{
    const store=useSessionStore.getState;
    store().startSessionV3('daily-prescribed-session',createTemplate('starter'));
    store().setPhase('block-active');
    store().completeSet();
    renderWithRouter('/session/:missionId',<ActiveSessionScreen/>);
    await screen.findByText('Rest period');
    act(()=>{for(let i=0;i<70;i++)store().tickWorkout();});
    expect(store().sessionV3).toMatchObject({phase:'resting',restSecondsRemaining:0,elapsedSeconds:60});
    expect(store().sessionV3?.blocks[0].restTaken).toEqual([60]);
    fireEvent.click(screen.getByRole('button',{name:'Start next set'}));
    expect(store().sessionV3?.phase).toBe('block-active');
  });

  it('prompts for weight logging after a weighted set and clears the prompt on skip', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createWeightedTemplate());
    useSessionStore.getState().setPhase('block-active');
    useSessionStore.getState().completeSet();

    renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    // WeightLogModal shows "How heavy did you go?" heading
    expect(await screen.findByText(/How heavy did you go\?/i)).toBeInTheDocument();
    // No previous weight logged for this exercise, so "Skip" button is shown in the modal
    // (there may also be a "Skip rest" button on the resting screen, so filter by exact label)
    const skipBtn = screen.getAllByRole('button', { name: /^skip$/i })[0];
    fireEvent.click(skipBtn);
    expect(screen.queryByText(/How heavy did you go\?/i)).not.toBeInTheDocument();
    expect(useSessionStore.getState().sessionV3?.weightLogPending).toBe(false);
  });

  it('keeps a confirmed weight on the specific set and leaves a skipped set null',()=>{
    const store=useSessionStore.getState;
    store().startSessionV3('general-training',createWeightedTemplate());
    store().setPhase('block-active');
    store().completeSet();
    store().dismissWeightLog(12.5);
    store().skipRest();
    store().completeSet();
    store().dismissWeightLog();
    expect(store().sessionV3?.blocks[0].setWeights).toEqual([12.5,null]);
  });

  it('marks completed block pills after advancing to the next block', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createTemplate('starter'));
    useSessionStore.getState().setPhase('block-active');
    useSessionStore.getState().completeSet();
    useSessionStore.getState().skipRest();
    useSessionStore.getState().completeSet();
    useSessionStore.getState().skipRest();
    useSessionStore.getState().completeSet();
    useSessionStore.getState().advanceBlock();
    useSessionStore.getState().setPhase('block-active');

    const { container } = renderWithRouter('/session/:missionId', <ActiveSessionScreen />);

    expect(await screen.findByText(/Block 2 of 2 - Secondary/i)).toBeInTheDocument();
    expect(container.querySelectorAll('[class*="blockPillDone"]').length).toBeGreaterThan(0);
  });

  it('keeps the welcome screen overflow guards in the CSS', () => {
    const cssPath = join(process.cwd(), 'src', 'screens', 'welcome', 'WelcomeScreen.module.css');
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('@media (max-width: 340px)');
    expect(css).toContain('flex-wrap: wrap');
  });
});

describe('session data boundaries', () => {
  it('shows the saved mission fraction separately from a completed workout', async () => {
    renderWithRouter('/session/summary', <SessionSummaryScreen />, {
      summaryV3: createSummaryState(), awardedXp: 100, completionRatio: 1,
      receipt: { missionProgress: 0.3333, awardedCoins: 40, missionXp: 0, skillXp: 0,
        statDeltas: { strength: 1, speed: 0, stamina: 0, discipline: 0 } },
    });
    expect(await screen.findByText('33%')).toBeInTheDocument();
    expect(screen.getByText('Gold earned')).toBeInTheDocument();
    expect(screen.getByText('Form not measured')).toBeInTheDocument();
  });

  it('displays heart rate only while a reading is available', () => {
    const { rerender } = render(<HRMonitor compact bpmState="live" />);
    expect(screen.getByText('NO SIGNAL')).toBeInTheDocument();
    rerender(<HRMonitor compact bpm={112} />);
    expect(screen.getByText('112')).toBeInTheDocument();
    rerender(<HRMonitor compact bpm={118} />);
    expect(screen.getByText('118')).toBeInTheDocument();
    rerender(<HRMonitor compact bpmState="disconnected" />);
    expect(screen.queryByText('118')).not.toBeInTheDocument();
  });

  it('starts a new mission week at midnight Monday UTC+8', () => {
    expect(getLocalMissionWeekKey(new Date('2026-12-20T15:59:59Z'))).toBe('2026-12-14');
    expect(getLocalMissionWeekKey(new Date('2026-12-20T16:00:00Z'))).toBe('2026-12-21');
  });

  it('allows real equipment even without a store purchase', () => {
    expect(normalizeMissionLoadoutItemIds(['bodyweight', 'dumbbells'], ['barbell', 'dumbbells']))
      .toEqual(['bodyweight', 'barbell', 'dumbbells']);
  });

  it('retains device location history only during sync of the same account', () => {
    const player = { userId: 'first', name: 'Example', rank: 'E' as const,
      stats: { strength: 1, speed: 1, stamina: 1, discipline: 1 } };
    hydrateLocalCompatibilityState(player);
    writeRecentExercises(['Push-ups']);
    appendSessionLocation({ lat: 1, lng: 2, sessionId: '1', recordedAt: new Date().toISOString() });
    hydrateLocalCompatibilityState(player);
    expect(readProgression().sessionLocations).toHaveLength(1);
    expect(readRecentExercises()).toEqual(['Push-ups']);
    hydrateLocalCompatibilityState({ ...player, userId: 'second' });
    expect(readProgression().sessionLocations).toHaveLength(0);
    expect(readRecentExercises()).toEqual([]);
  });
});
