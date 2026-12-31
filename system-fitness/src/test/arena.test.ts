import { workoutSwaps } from '../services/workoutSwaps';
import { durationSeconds, intervalLabel } from '../lib/workoutTarget';
import { trainingCalendar } from '../lib/reminders';
import { filterTraining, hasMainWork } from '../services/trainingRestrictions';
import { describe, expect, it } from 'vitest';
import { framingCue, counter, sample, getTrial, rankRules, type Run } from '../lib/trials';
import { weekPlan, sessionMinutes, fitWorkout } from '../lib/plan';
import { runtimeAssessmentEngine } from '../services/runtimeAssessment';
import { resumeTraining, trackTraining } from '../services/checkpoint';
import { useSessionStore } from '../stores/useSessionStore';

const day='2026-12-21';
describe('Arena and training',()=>{
  it('guides framing after an unusable sample',()=>{
    const body=Array.from({length:33},()=>({x:.5,y:.4,visibility:1}));
    expect(framingCue([],640,480)).toMatch(/Step into/);
    expect(framingCue([body,body],640,480)).toMatch(/one person/);
    expect(framingCue([body],640,480)).toMatch(/closer/);
    body[27].y=1;
    expect(framingCue([body],640,480)).toMatch(/back/);
    body[27].y=.6;
    body[15].visibility=body[16].visibility=.3;
    expect(framingCue([body],640,480)).toMatch(/wrist/);
  });
  it('does not assign competitive ranks from a high calibration',async()=>{
    const result=await runtimeAssessmentEngine.runCalibration([
      {testId:'strength',rawValue:100,completedAt:day},
      {testId:'squat',rawValue:100,completedAt:day},
      {testId:'stamina',rawValue:3000,completedAt:day},
    ]);
    expect(result.assignedRank).toBe('E');
    expect(getTrial('E','rank',day)?.goals).toEqual([10,5,15]);
    expect(getTrial('SSS','rank',day)?.target).toBe('Monarch');
    expect(getTrial('Monarch','rank',day)).toBeNull();
    expect(getTrial('SSS','weekly',day)?.movements).toHaveLength(3);
  });
  it('rotates weekly stages while keeping the right goal per movement',()=>{
    const weekly=['2026-12-21','2026-12-28','2027-01-04'].map(date=>getTrial('B','weekly',date)!);
    expect(new Set(weekly.map(t=>t.movements[0])).size).toBe(3);
    expect(weekly.map(t=>t.goals.join()).sort()).toEqual(['16,6,20','10,20,10','35,10,6'].sort());
    expect(getTrial('D','rank',day)).toMatchObject({movements:['squat','push','plank'],goals:[15,10,25]});
  });
  it('raises both the largest set and total for each exercise and all five stat gates at every rank',()=>{
    expect(rankRules.D).toMatchObject({physical:15,quick:15});
    let prior=[0,0,0,0,0,0,0,0];
    for(const rank of ['E','D','C','B','A','S','SS','SSS'] as const){
      const trial=getTrial(rank,'rank',day)!;
      const {physical,quick}=rankRules[trial.target];
      expect(trial.movements).toEqual(Array(trial.goals.length/3).fill(['squat','push','plank']).flat());
      const next=[physical,quick,...['squat','push','plank'].flatMap(move=>{
        const sets=trial.goals.filter((_,i)=>trial.movements[i]===move);
        return [Math.max(...sets),sets.reduce((a,b)=>a+b)];
      })];
      next.forEach((n,i)=>expect(n).toBeGreaterThan(prior[i]));
      prior=next;
    }
  });
  it('at least doubles the work at S, with harder circuits through Monarch',()=>{
    const totals=(rank:string)=>[0,1,2].map(i=>
      rankRules[rank].goals.reduce((sum,goal,j)=>sum+(j%3===i?goal:0),0));
    const a=totals('A');
    totals('S').forEach((goal,i)=>expect(goal).toBeGreaterThanOrEqual(2*a[i]));
    expect(['S','SS','SSS','Monarch'].map(rank=>totals(rank)[1])).toEqual([55,70,100,120]);
    for(const {physical,quick,goals} of Object.values(rankRules)){
      expect(Math.max(physical,quick)).toBeLessThanOrEqual(300);
      goals.forEach((goal,i)=>{
        expect(goal).toBeLessThan(240);
        if(i>=3)expect(goal).toBeGreaterThan(goals[i-3]);
      });
    }
  });
  it('uses separate elite stages, escalating survival rounds and week-long boss rotations',()=>{
    expect(getTrial('S','rank',day)?.goals).toEqual([40,30,75,55,40,105]);
    expect(getTrial('SS','rank',day)?.goals).toEqual([30,22,60,45,33,90,60,45,120]);
    expect(getTrial('SSS','rank',day)?.goals).toEqual([40,25,75,55,40,105,70,55,150]);
    const patterns=new Set<string>();
    for(let d=1;d<=20;d++){
      const trial=getTrial('E','survival','2026-12-'+String(d).padStart(2,'0'))!;
      patterns.add(trial.movements.join());
      for(const [move,targets] of Object.entries({squat:[4,8,12],push:[2,4,6],plank:[8,15,25]})){
        expect(trial.goals.filter((_,i)=>trial.movements[i]===move)).toEqual(targets);
      }
    }
    expect(patterns.size).toBe(3);
    const raid=getTrial('D','raid',day);
    expect(getTrial('D','raid','2026-12-27')).toEqual(raid);
    expect(getTrial('D','raid','2026-12-28')).not.toEqual(raid);
    expect(getTrial('D','raid','2027-01-04')).toEqual(raid);
  });
  it('rejects missing, cropped and multiple poses',()=>{
    const pose=Array.from({length:33},(_,i)=>({x:.5,y:.05+i*.027,visibility:.95}));
    expect(sample([pose],640,480,10)).toEqual([10,180,180,180,90]);
    expect(sample([],640,480,10)).toBeNull();
    expect(sample([pose,pose],640,480,10)).toBeNull();
    pose[27].y=1;
    pose[28].y=1;
    expect(sample([pose],640,480,10)).toBeNull();
  });
  it('requires a full extension, bend and return for each squat',()=>{
    const measure=counter('squat');
    expect(measure([0,175,170,175,88])).toBe(0);
    expect(measure([500,135,170,120,55])).toBe(0);
    expect(measure([1000,175,170,175,88])).toBe(0);
    expect(measure([1500,90,120,100,55])).toBe(0);
    expect(measure([2000,175,170,175,88])).toBe(1);
    expect(measure([2250,175,170,175,88])).toBe(1);
  });
  it('counts horizontal push-ups and uninterrupted holds only',()=>{
    const push=counter('push');
    push([0,175,175,170,5]);
    push([400,175,85,170,5]);
    expect(push([900,175,175,170,5])).toBe(1);
    let current=0;
    const plank=counter('plank',(_,n)=>{current=n;});
    for(let i=0;i<5;i++)plank([500*i,170,95,170,5]);
    expect(current).toBe(2);
    plank([2500,110,95,170,5]);
    expect(current).toBe(0);
    expect(plank([3000,170,95,170,5])).toBe(2);
  });
  it('does not transfer timed targets to restricted alternatives',()=>{
    const blocks=['Treadmill intervals','Barbell bench press','Dead bugs'].map(exerciseName=>({
      exerciseName,sets:2,reps:'60s',restSeconds:30,phase:'main' as const,
    }));
    const limits=(['upper-body','lower-body','core-back'] as const).map(area=>({area,description:'Test',reportedAt:day}));
    const first=filterTraining(blocks,limits.slice(0,2));
    expect(first.blocks).toEqual([blocks[2]]);
    expect(filterTraining(first.blocks,limits.slice(0,2)).warnings).toHaveLength(0);
    expect(hasMainWork(filterTraining(blocks,limits).blocks)).toBe(false);
  });
  it('keeps rest days, prioritizes missed stages and adapts to fatigue',()=>{
    const run:Run={...getTrial('E','rank',day)!,id:'1',finished_at:day,period:day,passed:false,results:[6,1]};
    const plan=weekPlan('endurance',[1,2,4,5,6],[run],day,20);
    expect(plan[0].type).toBe('upper-body');
    expect(plan[2].rest).toBe(true);
    expect(weekPlan('endurance',[1],[run],day,80)[0].type).toBe('mobility-recovery');
    expect(sessionMinutes([{exerciseName:'Plank',sets:2,reps:'30s',restSeconds:40}])).toBe(2);
  });
  it('carries a missed exam through a daily win and rest until training or promotion',()=>{
    const missed:Run={...getTrial('E','rank',day)!,id:'1',finished_at:day,period:day,passed:false,results:[6,1]};
    const daily:Run={...getTrial('E','daily',day)!,id:'2',finished_at:day,period:day,passed:true,results:[8]};
    const plan=weekPlan('endurance',[1,4],[daily,missed],'2026-12-22',20);
    expect(plan[0].focus).toBeUndefined();
    expect(plan[1].rest).toBe(true);
    expect(plan[3].focus).toBe('push');
    expect(weekPlan('general',[4],[daily,missed],'2027-01-07',20,{push:'2026-12-20'})[3].focus).toBe('push');
    expect(weekPlan('general',[4],[missed],'2026-12-24',20,{squat:'2026-12-23'})[3].focus).toBe('push');
    expect(weekPlan('general',[4],[missed],'2026-12-24',20,{push:'2026-12-23'})[3].focus).toBeUndefined();
    expect(weekPlan('general',[4],[{...missed,passed:true},missed],'2026-12-24',20)[3].focus).toBeUndefined();
  });
  it('preserves preparation and recovery when shortening a custom workout',()=>{
    const template:import('../domain/types').SessionTemplate={
      id:'t',label:'Workout',description:'',tier:'starter',workoutType:'upper-body',estimatedMinutes:22,
      equipment:['bodyweight'],rpeRange:[2,5],blocks:[
        {phase:'warm-up',exerciseName:'Walk',sets:1,reps:'30s',restSeconds:0},
        {phase:'main',exerciseName:'Rows',sets:5,reps:12,restSeconds:90},
        {phase:'main',exerciseName:'Push-ups',sets:5,reps:10,restSeconds:60},
        {phase:'cool-down',exerciseName:'Stretch',sets:1,reps:'30s',restSeconds:0},
      ]};
    const quick=fitWorkout(template,5);
    expect(quick.estimatedMinutes).toBeLessThanOrEqual(5);
    expect(quick.blocks[0]).toEqual(template.blocks[0]);
    expect(quick.blocks.at(-1)).toEqual(template.blocks.at(-1));
    expect(quick.blocks[1].restSeconds).toBe(90);
    expect(template.blocks[1].sets).toBe(5);
    expect(fitWorkout(template,0)).toBe(template);
  });
  it('exports only upcoming calendar slots in local time',()=>{
    const calendar=trainingCalendar([1,3],'18:00',new Date(2026,11,21,19));
    expect(calendar).toContain('DTSTART:20261223T180000');
    expect(calendar).toContain('BYDAY=MO,WE');
    expect(calendar).toContain('TRIGGER:-PT5M');
    expect(()=>trainingCalendar([],'18:00')).toThrow();
  });
  it('restores unfinished training only for the same account and clears completed work',()=>{
    const store=useSessionStore;
    const stop=trackTraining('a');
    store.getState().startSessionV3('general-training',{
      id:'s',label:'Core',description:'Test',workoutType:'full-body',tier:'starter',estimatedMinutes:2,
      equipment:['bodyweight'],rpeRange:[2,4],blocks:[{exerciseName:'Squat',sets:2,reps:5,restSeconds:30}],
    });
    store.getState().setPhase('block-active');
    store.getState().completeSet();
    store.getState().addRest();
    stop();
    store.getState().endSession();
    resumeTraining('b');
    expect(store.getState().sessionV3).toBeNull();
    resumeTraining('a');
    expect(store.getState().sessionV3?.restSecondsRemaining).toBe(60);
    const clear=trackTraining('a');
    store.getState().endSession();
    clear();
    resumeTraining('a');
    expect(store.getState().sessionV3).toBeNull();
  });
});

it('limits swaps to selected equipment and eligible movements with their own targets',()=>{
  const source={exerciseName:'Dumbbell rows',sets:2,reps:10,restSeconds:30};
  const limits=[{area:'core-back' as const,description:'',reportedAt:''}];
  expect(workoutSwaps(source,['dumbbells'],limits)).toEqual([]);
  expect(workoutSwaps(source,['dumbbells','resistance-bands'],limits).map(x=>x.exerciseName)).toEqual(['Resistance band rows']);
  expect(workoutSwaps({...source,exerciseName:'Plank',reps:'30s'},['bodyweight'],[])[0].reps).toBe(6);
  expect(workoutSwaps({...source,exerciseName:'Other'},[],[])).toEqual([]);
  expect(durationSeconds('2 min')).toBe(120);
  expect(durationSeconds('30s sprint / 60s walk')).toBe(90);
  expect(intervalLabel('30s sprint / 60s walk',32)).toBe('walk · 58s');
});
