import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { TrainingProgram } from '../screens/missions/TrainingProgram';
import { FocusSelectScreen } from '../screens/session/FocusSelectScreen';
import { prepExercise, prepState } from '../lib/examProgress';
import * as programs from '../services/trainingProgram';
import type { SessionTemplate } from '../domain/types';

beforeEach(()=>{localStorage.clear();vi.restoreAllMocks();});

it.each(['squat','push','plank'] as const)('keeps %s first in a five-minute preparation session',async move=>{
  const router=createMemoryRouter([
    {path:'/session/focus',element:<FocusSelectScreen/>},
    {path:'/session/general-training',element:<p>Prepared</p>}
  ],{initialEntries:[{pathname:'/session/focus',state:prepState(move)}]});
  render(<RouterProvider router={router}/>);
  fireEvent.click(screen.getByRole('button',{name:'5 min'}));
  fireEvent.click(screen.getByRole('button',{name:/Preview workout/}));
  await screen.findByText('Prepared',undefined,{timeout:3000});
  const template:SessionTemplate=router.state.location.state.template;
  expect(template.equipment).toEqual(['bodyweight']);
  expect(template.blocks.find(b=>b.phase==='main')?.exerciseName).toBe(prepExercise[move]);
});

it('keeps restricted exam movements out of training',()=>{
  localStorage.setItem('sysfit-injury-restrictions',JSON.stringify([{area:'upper-body',reportedAt:new Date().toISOString()}]));
  const router=createMemoryRouter([{path:'/session/focus',element:<FocusSelectScreen/>}],
    {initialEntries:[{pathname:'/session/focus',state:prepState('push')}]});
  render(<RouterProvider router={router}/>);
  expect(screen.getByRole('button',{name:/Preview workout/})).toBeDisabled();
});

const data:programs.TrainingProgress={week:0,start:null,targets:{},exercises:[],weeks:[0,1,2,3,4].map(week=>({
  week,first_day:'2026-12-22',active:2,sessions:2,sets:week?11:10,partial:0,hard:0
}))};

it('starts a program, shows the weekly comparison and offers prior weeks',async()=>{
  const start=vi.spyOn(programs,'startTrainingCycle').mockResolvedValue('2026-12-22');
  vi.spyOn(programs,'loadTrainingProgress').mockResolvedValueOnce(data).mockResolvedValue({...data,start:'2026-12-22',week:2});
  const router=createMemoryRouter([{path:'/',element:<TrainingProgram tab="weekly"/>}]);
  render(<RouterProvider router={router}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Start program'}));
  await waitFor(()=>expect(start).toHaveBeenCalledOnce());
  fireEvent.change(await screen.findByRole('combobox'),{target:{value:'1'}});
  expect(screen.getByText(/1 set more than last week/)).toBeInTheDocument();
});

it('shows a change in load only for comparable sets',()=>{
  const last={day:'2026-12-21',target:'10',sets:2,done:true,effort:3,amounts:[10,10],weights:[10,10]};
  const entry={...last,weights:[12.5,12.5]};
  const exercise={name:'Dumbbell rows',timed:false,heaviest:12.5,best:10,last_day:last.day,entries:[entry,last]};
  expect(programs.exerciseChange(exercise)).toContain('+2.5 kg');
  expect(programs.exerciseChange({...exercise,entries:[{...entry,weights:[null,12.5]},last]})).toContain('Compare individual sets');
  expect(programs.setSummary({...entry,weights:[0,null]},false)).toBe('10 reps BW · 10 reps');
});
