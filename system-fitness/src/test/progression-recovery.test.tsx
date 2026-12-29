import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { RequireCompletedOnboardingGate } from '../app/RouteGates';
import type { UserProfile } from '../domain/types';
import { rawToStatValue } from '../lib/formulas';
import { runtimeAssessmentEngine } from '../services/runtimeAssessment';
import { useAuthStore } from '../stores/useAuthStore';
import { useSessionStore } from '../stores/useSessionStore';
import { useOnboardingStore } from '../stores/useOnboardingStore';
import { CalibrationActiveScreen } from '../screens/onboarding/CalibrationActiveScreen';
import { StaminaOutdoorRunScreen } from '../screens/onboarding/StaminaOutdoorRunScreen';
import { RecalibrationScreen } from '../screens/onboarding/RecalibrationScreen';
import { LevelUpScreen } from '../screens/overlays/LevelUpScreen';

function login(){
  useAuthStore.getState().setUser({id:'user',onboardingComplete:true} as UserProfile);
  useAuthStore.getState().setReady(true);
}
afterEach(()=>{
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  useSessionStore.getState().endSession();
  useAuthStore.setState(useAuthStore.getInitialState());
  useOnboardingStore.getState().resetOnboarding();
  localStorage.clear();
});

it('scores each stamina variant in its own units and preserves legacy inputs',async()=>{
  expect(rawToStatValue('stamina',35,'high-knees-30s')).toBe(50);
  expect(rawToStatValue('stamina',210,'high-knees-3min')).toBe(50);
  expect(rawToStatValue('stamina',360,'distance-3min')).toBe(50);
  expect(rawToStatValue('stamina',360)).toBe(50);
  expect(rawToStatValue('stamina',120,'high-knees-30s')).toBe(100);
  expect(rawToStatValue('stamina',5,'step-rpe')).toBe(20);
  const result=await runtimeAssessmentEngine.runCalibration([
    {testId:'stamina',staminaTest:'step-rpe',rawValue:1,completedAt:new Date().toISOString()},
  ]);
  expect(result.stats.stamina).toBe(80);
});

it('accepts a zero starting count and rejects fractional reps without rounding',()=>{
  render(<MemoryRouter initialEntries={['/calibration/strength']}><Routes>
    <Route path="/calibration/:testId" element={<CalibrationActiveScreen/>}/>
    <Route path="/onboarding/calibration/squat" element={<p>Next assessment</p>}/>
  </Routes></MemoryRouter>);
  const input=screen.getByRole('spinbutton');
  const submit=screen.getByRole('button',{name:'Save & next test'});
  fireEvent.change(input,{target:{value:'4.8'}});
  fireEvent.click(submit);
  expect(screen.getByText(/whole number/)).toBeInTheDocument();
  fireEvent.change(input,{target:{value:'0'}});
  fireEvent.click(submit);
  expect(useOnboardingStore.getState().calibrationInputs[0].rawValue).toBe(0);
  expect(screen.getByText('Next assessment')).toBeInTheDocument();
});

it('keeps the outdoor timer running when GPS fails and clears its watcher',()=>{
  vi.useFakeTimers();
  const original=Object.getOwnPropertyDescriptor(navigator,'geolocation');
  const clearWatch=vi.fn();
  let denied!:()=>void;
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
    watchPosition:(_:unknown,fail:()=>void)=>{denied=fail;return 42;},clearWatch,
  }});
  try{
    render(<MemoryRouter><StaminaOutdoorRunScreen/></MemoryRouter>);
    act(()=>denied());
    expect(clearWatch).toHaveBeenCalledWith(42);
    expect(screen.getByText(/timer is still running/)).toBeInTheDocument();
    act(()=>vi.advanceTimersByTime(179000));
    expect(screen.queryByRole('spinbutton')).toBeNull();
    act(()=>vi.advanceTimersByTime(1000));
    expect(screen.getByRole('spinbutton')).toHaveValue(null);
  }finally{
    if(original)Object.defineProperty(navigator,'geolocation',original);
    else Reflect.deleteProperty(navigator,'geolocation');
  }
});

it('keeps the legacy recalibration screen free of manual score inputs',()=>{
  localStorage.setItem('sysfit-injury-restrictions',JSON.stringify([{area:'lower-body',reportedAt:new Date().toISOString()}]));
  render(<MemoryRouter><RecalibrationScreen/></MemoryRouter>);
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(screen.getByRole('heading',{name:'Hunter Assessment'})).toBeInTheDocument();
});

it('displays confirmed level rewards without promising an unearned bonus',()=>{
  login();
  localStorage.setItem('sysfit-progression',JSON.stringify({level:5,rank:'E',unlockedTitleModifiers:['Focused']}));
  const receipt={prevLevel:4,newLevel:5,leveledUp:true,awardedXp:85,awardedCoins:10};
  render(<MemoryRouter initialEntries={[{pathname:'/level-up',state:{userId:'user',returnState:{userId:'user',receipt}}}]}>
    <LevelUpScreen/>
  </MemoryRouter>);
  expect(screen.getByText(/Title unlocked · Focused/)).toBeInTheDocument();
  expect(screen.getByText(/\+85 XP/)).toHaveTextContent('+10 Gold');
  expect(screen.queryByText(/48 hours/)).toBeNull();
});

it('lets hunters confirm a saved workout when new training requires recalibration',()=>{
  login();
  localStorage.setItem('sysfit-progression',JSON.stringify({pendingCalibration:true}));
  const open=()=>render(<MemoryRouter initialEntries={['/session/general-training']}><Routes>
    <Route element={<RequireCompletedOnboardingGate/>}>
      <Route path="/session/:id" element={<p>Finish save</p>}/>
    </Route>
    <Route path="/recalibration" element={<p>Assessment required</p>}/>
  </Routes></MemoryRouter>);
  const gated=open();
  expect(screen.getByText('Assessment required')).toBeInTheDocument();
  gated.unmount();
  useSessionStore.setState({sessionV3:{missionId:'general-training',phase:'summary'} as NonNullable<ReturnType<typeof useSessionStore.getState>['sessionV3']>});
  open();
  expect(screen.getByText('Finish save')).toBeInTheDocument();
});
