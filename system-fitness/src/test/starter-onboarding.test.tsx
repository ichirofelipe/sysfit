import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { CalibrationIntroScreen } from '../screens/onboarding/CalibrationIntroScreen';
import { FirstMissionScreen } from '../screens/onboarding/FirstMissionScreen';
import { useOnboardingStore } from '../stores/useOnboardingStore';

const fake = vi.hoisted(() => ({ save: vi.fn(), compute: vi.fn(), setUser: vi.fn() }));
vi.mock('../services/supabasePlayerState', () => ({ completeSupabaseOnboarding: fake.save }));
vi.mock('../services', () => ({ services: { prescription: { computeInitialScore: fake.compute } } }));
vi.mock('../services/sessionPersistence', () => ({ readTrustBadge: () => ({}), readProgression: () => ({}) }));
vi.mock('../components', async () => ({
  RankSigil: (await import('../components/RankSigil/RankSigil')).RankSigil,
  AppShell: ({children}: {children: React.ReactNode}) => children,
}));
vi.mock('../stores/useAuthStore', () => {
  const state = { currentUser: { id: 'rookie', name: 'Rookie' }, setUser: fake.setUser };
  return { useAuthStore: (select: (s: typeof state) => unknown) => select(state) };
});

function Destination() {
  const location = useLocation();
  return <p>{location.pathname + location.search}</p>;
}

afterEach(() => {
  cleanup();
  useOnboardingStore.getState().resetOnboarding();
  vi.resetAllMocks();
});

it.each([
  ['Dungeon Gates', '/arena/dungeon'],
  ['Daily trial', '/arena?mode=daily'],
  ['Assessment', '/recalibration'],
  ['Go to News', '/feed'],
])('saves the starter profile and opens %s without a prescribed session', async (label, path) => {
  useOnboardingStore.setState({ profileInput: { age: 27, sex: 'other', heightCm: 165, weightKg: 62 } });
  fake.save.mockResolvedValue({ id: 'rookie', onboardingComplete: true });
  render(<MemoryRouter initialEntries={['/start']}>
    <Routes>
      <Route path="/start" element={<CalibrationIntroScreen/>}/>
      <Route path="/onboarding/rank" element={<FirstMissionScreen/>}/>
      <Route path="*" element={<Destination/>}/>
    </Routes>
  </MemoryRouter>);
  expect(screen.getByRole('img',{name:'Rank E badge'})).toBeVisible();
  expect(screen.getByText(/All five stats start at 5/)).toBeVisible();
  expect(screen.queryByText(/1,500 Gold/)).toBeNull();
  fireEvent.click(screen.getByText('Continue to hunter setup'));
  fireEvent.click(screen.getByRole('button',{name:new RegExp(label)}));
  expect(await screen.findByText(path)).toBeVisible();
  expect(fake.compute).not.toHaveBeenCalled();
  expect(fake.save).toHaveBeenCalledTimes(1);
  expect(fake.save.mock.calls[0][0].assessmentResult.stats).toEqual({strength:5,speed:5,stamina:5,discipline:0});
  expect(fake.setUser).toHaveBeenCalledWith({id:'rookie',onboardingComplete:true});
});
