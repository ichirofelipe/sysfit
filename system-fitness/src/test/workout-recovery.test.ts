import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionTemplate, UserProfile } from '../domain/types';
import { computeSQSv5Detailed } from '../lib/formulas';
import { hasPendingWorkout, isWorkoutSaved, watchTrainingAccounts } from '../services/checkpoint';
import { useAuthStore } from '../stores/useAuthStore';
import { pauseSeconds, useSessionStore } from '../stores/useSessionStore';

const store = useSessionStore.getState;
const auth = useAuthStore.getState;
const template: SessionTemplate = {
  id:'test', label:'Training', workoutType:'full-body', tier:'starter', equipment:['bodyweight'],
  description:'Test', estimatedMinutes:5, rpeRange:[2,4],
  blocks:[{exerciseName:'Push-ups', sets:3, reps:10, restSeconds:30},
    {exerciseName:'Plank', sets:1, reps:'30s', restSeconds:0}],
};
function start() {
  store().startSessionV3('general-training',template);
  store().setPhase('block-active');
}
function tick(seconds:number) {
  for(let i=0;i<seconds;i++) store().tickWorkout();
}
let stop:(()=>void)|undefined;
afterEach(()=>{
  stop?.();
  stop=undefined;
  vi.useRealTimers();
  store().endSession();
  auth().clearUser();
  localStorage.clear();
});

describe('workout recovery',()=>{
  it('keeps the correct saved sets and pending receipt through logout and account switches',()=>{
    vi.useFakeTimers();
    stop=watchTrainingAccounts();
    const a={id:'one'} as UserProfile;
    const b={id:'two'} as UserProfile;
    auth().setUser(a);
    start();
    store().completeSet();
    tick(4);
    auth().clearUser();
    expect(store().sessionV3).toBeNull();
    auth().setUser(b);
    expect(store().sessionV3).toBeNull();
    start();
    store().completePartialSet(3);
    store().skipRest();
    store().pauseSession();
    store().setPhase('end-early');
    store().setPhase('summary');
    const id=store().sessionV3!.startTime;
    vi.advanceTimersByTime(26*3600000);
    auth().syncUser(a);
    expect(store().sessionV3).toMatchObject({reps:10,restSecondsRemaining:26,phase:'resting'});
    expect(isWorkoutSaved(a.id,store().sessionV3!)).toBe(true);
    store().endSession();
    auth().setUser(b);
    expect(hasPendingWorkout(b.id,id)).toBe(true);
    expect(store().sessionV3).toMatchObject({reps:3,phase:'summary'});
    auth().setUser(a);
    expect(store().sessionV3).toBeNull();
  });

  it('recovers from unreadable local storage and leaves a timed set stopped on restore',()=>{
    localStorage.setItem('sysfit:workout:v1:first','{');
    const user={id:'first'} as UserProfile;
    auth().setUser(user);
    stop=watchTrainingAccounts();
    start();
    store().advanceBlock(0);
    store().setTimerRunning(true);
    tick(5);
    auth().clearUser();
    auth().setUser(user);
    tick(5);
    expect(store().sessionV3).toMatchObject({timerRunning:false,timedSeconds:5,elapsedSeconds:10});
  });

  it('saves measured timed effort and the open pause on early finish without granting completion',()=>{
    vi.useFakeTimers();
    start();
    store().advanceBlock(0);
    store().setTimerRunning(true);
    tick(9);
    store().pauseSession();
    vi.advanceTimersByTime(640000);
    store().pauseSession();
    expect(pauseSeconds(store().sessionV3!)).toBe(640);
    store().setPhase('end-early');
    vi.advanceTimersByTime(4000);
    store().setPhase('summary');
    tick(2);
    store().resumeSession();
    store().advanceBlock();
    expect(store().sessionV3).toMatchObject({elapsedSeconds:9,isPaused:false,phase:'summary',
      totalPauseDurationSeconds:644,pauseCount:1,xpEarned:0});
    expect(store().sessionV3?.blocks[1]).toMatchObject({completedSeconds:9,setAmounts:[9],done:false});
  });

  it('does not accept out-of-phase sets, duplicate advances, or invalid partial entries',()=>{
    store().startSessionV3('general-training',template);
    store().completeSet();
    store().setPhase('block-active');
    store().pauseSession();
    store().completePartialSet(3);
    store().skipRest();
    expect(store().sessionV3?.phase).toBe('paused');
    store().resumeSession();
    for(const amount of [-1,0,0.6,10,99,NaN]) store().completePartialSet(amount);
    store().advanceBlock();
    expect(store().sessionV3).toMatchObject({reps:0,currentBlockIndex:0,phase:'block-active'});
    store().completePartialSet(4);
    store().completeSet();
    store().advanceBlock(0);
    store().advanceBlock(0);
    expect(store().sessionV3).toMatchObject({reps:4,xpEarned:0,currentBlockIndex:1,phase:'block-active'});
  });

  it('only credits prescribed seconds between logged sets and never adds pause time',()=>{
    start();
    store().completeSet();
    store().addRest();
    tick(45);
    store().skipRest();
    store().completeSet();
    tick(6);
    const quality=()=>computeSQSv5Detailed({
      blocks:store().sessionV3!.blocks,blocksDone:0,totalBlocks:2,justRightRatings:0,totalRatings:0,
      totalPauseDurationSeconds:600,prescribedRestPerSetSeconds:30,setsCompleted:3,
    }).components;
    expect(quality()).toMatchObject({restTaken:30,restBudget:30,restScore:15});
    store().skipRest();
    store().completeSet();
    expect(quality()).toMatchObject({restTaken:36,restBudget:60,restScore:9});
  });
});
