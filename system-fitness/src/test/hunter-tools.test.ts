import {expect,it,vi} from 'vitest';
import {detectionReview} from '../lib/detectionReview';
import {reminderPlan,scheduleTraining,savedTime} from '../services/trainingNotifications';
import {LocalNotifications} from '@capacitor/local-notifications';

vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'}}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:{getState:()=>({currentUser:{id:'hunter'}})}}));
vi.mock('@capacitor/local-notifications',()=>({LocalNotifications:{
  requestPermissions:vi.fn(async()=>({display:'granted'})),schedule:vi.fn(),cancel:vi.fn(),
}}));

it('keeps target and free checks separate and counts both types of incorrect clears',()=>{
  const sample={movement:'Jacks',unit:'reps',observed:4,detected:5,difference:1,goal:5,totalFrames:20,usableFrames:15,trackingGaps:0};
  const rows=detectionReview([sample,{...sample,observed:5,detected:4,difference:-1},{...sample,goal:null}]);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({falseClears:1,missedClears:1,over:1,under:1,mae:1,bias:0,usable:75});
  expect(rows[1].falseClears).toBe(0);
});
it('maps ISO weekdays to Android weekdays, rejects invalid schedules and removes duplicate days',()=>{
  const plan=reminderPlan([1,7,1],'07:05');
  expect(plan.map(n=>n.schedule.on.weekday)).toEqual([2,1]);
  expect(plan[0].schedule.on).toMatchObject({hour:7,minute:5});
  expect(()=>reminderPlan([8],'07:05')).toThrow();
  expect(()=>reminderPlan([1],'24:00')).toThrow();
});
it('checks permission before replacing reminders and can cancel them without another prompt',async()=>{
  await scheduleTraining([2,4],'18:10');
  expect(savedTime()).toBe('18:10');
  vi.mocked(LocalNotifications.requestPermissions).mockResolvedValueOnce({display:'denied'});
  await expect(scheduleTraining([1],'09:00')).rejects.toThrow(/Allow SYSFIT/);
  expect(savedTime()).toBe('18:10');
  await scheduleTraining([],'');
  expect(savedTime()).toBe('');
  expect(LocalNotifications.cancel).toHaveBeenCalledTimes(2);
  expect(LocalNotifications.requestPermissions).toHaveBeenCalledTimes(2);
});
