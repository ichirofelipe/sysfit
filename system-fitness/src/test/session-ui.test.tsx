import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ActiveSessionScreen } from '../screens/session/ActiveSessionScreen';
import { SessionSummaryScreen } from '../screens/session/SessionSummaryScreen';
import { ExercisePostureCard } from '../components/ExercisePostureCard/ExercisePostureCard';
import { lookupExerciseMedia } from '../lib/exerciseMedia';
import { buildFocusTarget } from '../lib/sessionFocus';
import { useSessionStore, type SessionV3State } from '../stores/useSessionStore';
import { logWeightForExercise } from '../services/sessionPersistence';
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
      useSessionStore.getState().tickElapsed();
    });

    expect(screen.getByRole('button', { name: 'ON' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Guided rep cadence/i)).toBeInTheDocument();
  });

  it('falls back to illustration media when a photo posture asset fails', () => {
    const media = lookupExerciseMedia('Push-ups');
    const { container } = render(<ExercisePostureCard media={media} />);
    expect(screen.queryByAltText(/Push-ups pose/i)).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('starts a session route safely from route state when the store is empty', async () => {
    renderWithRouter('/session/:missionId', <ActiveSessionScreen />, { template: createTemplate('starter') });

    expect(await screen.findByRole('button', { name: /Start session/i })).toBeInTheDocument();
    expect(useSessionStore.getState().sessionV3?.missionId).toBe('daily-prescribed-session');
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

  it('renders the v5 summary pause cap card and interactive RPE selector', async () => {
    const { container } = renderWithRouter('/session/summary', <SessionSummaryScreen />, { summaryV3: createSummaryState() });

    expect(await screen.findByText(/Pause enforcement/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Back & biceps/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Blocks: 2\/2/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /4Hard/i }));
    expect(screen.getByText(/4 selected/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u00C2\u00C3\u00E2]/);
  });

  it('shows the focus badge on the paused screen', async () => {
    useSessionStore.getState().startSessionV3(
      'daily-prescribed-session',
      createTemplate('starter', buildFocusTarget('upper-body', 'shoulders')),
    );
    useSessionStore.getState().setPhase('paused');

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
    expect(screen.getByText(/last logged x3/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u00C2\u00C3\u00E2]/);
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

  it('marks completed block pills after advancing to the next block', async () => {
    useSessionStore.getState().startSessionV3('daily-prescribed-session', createTemplate('starter'));
    useSessionStore.getState().setPhase('block-active');
    useSessionStore.getState().completeSet();
    useSessionStore.getState().completeSet();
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
