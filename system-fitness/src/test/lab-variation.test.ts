import {expect,it} from 'vitest';
import {labCounter,observe,type Experiment} from '../lib/movementLab';
import {pose} from './labPoses';

const paths:Record<Experiment,string[]>={
  jacks:['open','start'],lunges:['back','start'],knees:['left','right'],
  climbers:['right','left'],jumps:['crouch','flight','start'],
  burpees:['crouch','plank','crouch','start'],wall:['seated'],calves:['raised','start'],
};

// Exercise the same reader and counter with synthetic landmark geometry, not a
// substitute for checking whether the pose model can see a person in a video.
for(const key of Object.keys(paths) as Experiment[]){
  for(const interval of [67,100,150]){
    for(const view of ['wide','portrait','mirror','tilted']){
      it(`${key} completes at ${interval} ms per frame in ${view} view`,()=>{
        const run=labCounter(key);
        let now=0;
        function step(phase:string){
          now+=interval;
          const w=view==='wide'?640:480,h=view==='wide'?480:640;
          const points=pose(key,phase).map(({x,y,visibility},i)=>{
            const k=view==='tilted'?1/(1+(240-y*480)*.0004):view==='wide'?.85:1.2;
            const dx=(x*640-320)*k*(view==='mirror'?-1:1);
            return {x:.5+(dx+Math.sin(i+now))/w,
              y:.5+((y*480-240)*k+Math.cos(i+now))/h,visibility};
          });
          return run(now,observe(key,[points],w,h));
        }
        for(let i=0;i<21;i++)step('start');
        expect(step('start')).toMatchObject({calibrated:true,total:0});
        for(const phase of paths[key]){
          const n=key==='wall'?Math.ceil(1100/interval):Math.ceil(300/interval);
          for(let i=0;i<n;i++)step(phase);
        }
        const last=step(paths[key].at(-1)!);
        expect(last).toMatchObject({lost:0,total:key==='knees'||key==='climbers'?2:1});
      });
    }
  }
}

it('uses two distinct sustained setup lifts, then credits only the opposite side',()=>{
  const run=labCounter('knees');
  let ms=0;
  function show(phase:string){
    const frame=observe('knees',[pose('knees',phase)],640,480);
    run(ms+=100,frame);
    return run(ms+=100,frame);
  }
  expect(show('left').calibrated).toBe(false);
  expect(show('left').calibrated).toBe(false);
  expect(show('right')).toMatchObject({calibrated:true,total:0});
  expect(show('right').total).toBe(0);
  expect(show('left').total).toBe(1);
});

it('starts a new wall timer from seated, and breaks the hold if depth is lost',()=>{
  const run=labCounter('wall');
  const sit=observe('wall',[pose('wall','seated')],640,480)!;
  for(let i=0;i<=22;i++)run(i*100,sit);
  expect(run(2300,sit)).toMatchObject({total:1,current:1});
  expect(run(2350,{...sit,lift:[.27,.34]}).current).toBe(1);
  expect(run(2400,{...sit,knee:[135,134]})).toMatchObject({total:1,current:0});
  expect(run(2500,sit).current).toBe(0);
  expect(run(2600,{...sit,lift:[.34,.34]}).discarded).toBe(2);
});

it('does not combine a squat, standing pause and a separate jump',()=>{
  const run=labCounter('jumps');
  let ms=0;
  for(const phase of ['start','crouch','start','flight','start']){
    const f=observe('jumps',[pose('jumps',phase)],640,480);
    for(let i=0;i<15;i++)expect(run(ms+=100,f).total).toBe(0);
  }
});

it('rejects a shared vertical shift, a single heel and a toe-only camera wobble',()=>{
  const run=labCounter('calves');
  let ms=0;
  for(const phase of ['start','shift','start','single','start','toes','start']){
    const points=pose('calves',phase);
    points.forEach((p,i)=>{
      if(phase==='shift')p.y-=9/480;
      if(phase==='toes' && i>=31)p.y+=10/480;
    });
    for(let i=0;i<16;i++)expect(run(ms+=100,observe('calves',[points],640,480)).total).toBe(0);
  }
});

it('requires a fresh floor reference after moving both feet and keeps earned reps',()=>{
  const run=labCounter('calves');
  let ms=0;
  function frame(phase:string,offset=0){
    const body=pose('calves',phase).map(p=>({...p,x:p.x+offset}));
    return run(ms+=100,observe('calves',[body],640,480));
  }
  for(let i=0;i<16;i++)frame('start');
  frame('raised');frame('raised');frame('start');
  expect(frame('start').total).toBe(1);
  for(let i=0;i<7;i++)frame('start',.1);
  expect(frame('start',.1).calibrated).toBe(false);
  for(let i=0;i<14;i++)frame('start',.1);
  expect(frame('start',.1)).toMatchObject({calibrated:true,total:1,calibrations:2});
});
