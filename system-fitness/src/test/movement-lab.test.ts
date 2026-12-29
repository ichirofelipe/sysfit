import {it,expect} from 'vitest';
import {labCounter,observe,experiments,type Experiment} from '../lib/movementLab';
import {pose} from './labPoses';
import {calibrationCue,extraRound,getTrial} from '../lib/trials';

function drill(key:Experiment){
  const count=labCounter(key);
  let t=50000;
  const tick=(phase:string|null,step=100)=>{
    t+=step;
    return count(t,phase?observe(key,[pose(key,phase)],640,480):null);
  };
  const show=(phase:string,n=3)=>{
    let result=tick(phase);
    for(let i=1;i<n;i++)result=tick(phase);
    return result;
  };
  expect(tick('start').calibrated).toBe(false);
  expect(show('start',14).calibrated).toBe(true);
  return {tick,show};
}
it('rejects missing, cropped, unreliable and multiple bodies for all eight drills',()=>{
  for(const key of Object.keys(experiments) as Experiment[]){
    const body=pose(key);
    expect(observe(key,[body,body],640,480)).toBeNull();
    expect(observe(key,[],640,480)).toBeNull();
    expect(observe(key,[body],640,480)).not.toBeNull();
    expect(observe(key,[body.map((p,i)=>i===27?{...p,x:0}:p)],640,480)).toBeNull();
    body[25].visibility=NaN;
    expect(observe(key,[body],640,480)).toBeNull();
  }
});
it('allows overlapping side joints only with a visible near side and confident estimates',()=>{
  const p=pose('wall');
  p[25]={...p[25],visibility:.12,presence:.98};
  expect(observe('wall',[p],640,480)).toBeTruthy();
  expect(observe('knees',[p],640,480)).toBeNull();
  p[25].presence=.1;
  expect(observe('wall',[p],640,480)).toBeNull();
  p[25].presence=.98;
  p[26].visibility=.1;
  expect(observe('wall',[p],640,480)).toBeNull();
});

it('pauses initial calibration for an isolated dropout across all drills but resets for another person',()=>{
  for(const key of Object.keys(experiments) as Experiment[]){
    const count=labCounter(key);
    const o=observe(key,[pose(key)],640,480);
    for(let i=6;i<=10;i++)expect(count(i*100,o).calibrated).toBe(false);
    expect(count(1100,null,true).progress).toBe(0);
    for(let i=0;i<15;i++)expect(count(1200+i*100,i%5===4?null:o).calibrated).toBe(false);
    expect(count(2700,o).calibrated,key).toBe(true);
  }
});
it('requires a sustained view, resets unstable calibration and ignores duplicate timestamps',()=>{
  const counter=labCounter('jacks');
  const frame=observe('jacks',[pose('jacks')],640,480)!;
  for(let i=0;i<18;i++)expect(counter(5000+i*100,{...frame,shoulderWidth:.2}).calibrated).toBe(false);
  for(let i=0;i<18;i++)expect(counter(6800+i*100,{...frame,hipY:frame.hipY+i%2*20}).calibrated).toBe(false);
  const stable=counter(8600,frame);
  expect(counter(8600,null).frames).toBe(stable.frames);
  expect(counter(10600,frame).calibrated).toBe(false);
});
it('allows a small ankle dip at landing but not a raised foot in a jumping jack',()=>{
  for(const offset of [-.14,.14,.2]){
    const count=labCounter('jacks');
    const base=observe('jacks',[pose('jacks')],640,480)!;
    const open=observe('jacks',[pose('jacks','open')],640,480)!;
    for(let i=0;i<=14;i++)count(i*100,base);
    count(1500,open);count(1600,open);
    const landing=observe('jacks',[pose('jacks')],640,480)!;
    landing.ankleY[0]+=offset*base.scale;
    count(1700,landing);
    expect(count(1800,landing).total).toBe(offset===.14?1:0);
  }
});

it('requires the entire movement and clears partial transitions after lost tracking',()=>{
  for(const [key,sequence] of [
    ['jacks',['open']],['lunges',['back']],['jumps',['crouch','flight']],
    ['burpees',['crouch','plank','crouch']],['calves',['raised']],
  ] as [Experiment,string[]][]){
    const {tick,show}=drill(key);
    for(const phase of sequence)expect(show(phase).total).toBe(0);
    tick(null);
    expect(show('start')).toMatchObject({total:0,lost:1,discarded:1});
    for(const phase of sequence)show(phase);
    expect(show('start').total,key).toBe(1);
    expect(show('start').total).toBe(1);
  }
});
it('rejects incomplete and lookalike movements',()=>{
  for(const [key,sequence] of [
    ['jacks',['arms','legs']],['lunges',['forward']],['lunges',['crouch']],
    ['jumps',['crouch','raised']],['burpees',['plank']],['burpees',['crouch']],
    ['calves',['single']],['calves',['flight']],
  ] as [Experiment,string[]][]){
    const {show}=drill(key);
    for(const phase of sequence)show(phase);
    expect(show('start').total,key).toBe(0);
  }
  const {tick,show}=drill('jacks');
  tick('open');
  expect(show('start').total).toBe(0);
});
it('requires alternating knees and keeps the previous side over short tracking gaps',()=>{
  for(const key of ['knees','climbers'] as const){
    const {tick,show}=drill(key);
    expect(show('left').total).toBe(1);
    tick(null);show('start');
    expect(show('left').total).toBe(1);
    expect(show('right').total).toBe(2);
    expect(show('start').events).toHaveLength(2);
  }
});
it('tracks the longest continuous wall sit and requires recalibration after a long gap',()=>{
  const {tick,show}=drill('wall');
  expect(show('seated',22).current).toBe(2);
  expect(tick(null)).toMatchObject({total:2,current:0,lost:1});
  expect(tick('seated').current).toBe(0);
  expect(tick('seated',2000)).toMatchObject({total:2,current:0,calibrated:false});
  expect(show('start',14)).toMatchObject({calibrations:2,total:2});
  expect(show('seated',32)).toMatchObject({total:3,current:3});
});
it('uses the calibrated profile direction for either facing, even when the nose turns during the step',()=>{
  for(const mirror of [true,false]){
    const count=labCounter('lunges');
    let ms=100;
    function step(phase:string){
      const body=pose('lunges',phase);
      if(mirror)body.forEach(point=>{point.x=1-point.x;});
      if(phase==='back')body[0].visibility=0;
      return count(ms+=90,observe('lunges',[body],640,480));
    }
    for(let i=0;i<18;i++)step('start');
    step('forward');step('forward');step('start');
    expect(step('start').total).toBe(0);
    step('back');step('back');step('start');
    expect(step('start').total).toBe(1);
  }
});
it('uses front-view lift and support for a knee aligned with its hip, rejecting two lifted feet',()=>{
  const count=labCounter('knees');
  const body=pose('knees');
  const frame=(ms:number)=>count(ms,observe('knees',[body],640,480));
  for(let i=0;i<15;i++)frame(i*100);
  body[25].y=body[23].y+.01;
  body[27].y=body[28].y=.68;
  frame(1500);
  expect(frame(1600).total).toBe(0);
  body[28].y=400/480;
  frame(1700);
  expect(frame(1800).total).toBe(1);
});
it('calibrates starting position by movement and caps each endless round',()=>{
  expect(calibrationCue('push',[0,170,90,170,5])).toMatch(/arms extended/);
  expect(calibrationCue('plank',[0,170,90,170,5])).toBe('');
  expect(calibrationCue('squat',[0,170,90,170,5])).toMatch(/Stand/);
  expect(extraRound(4).goals).toEqual([14,7,30]);
  expect(extraRound(1000).goals).toEqual([35,30,75]);
  let prior='';
  const seen=new Set();
  for(let i=0;i<50;i++){
    const day=new Date(Date.UTC(2027,0,1+i)).toISOString().slice(0,10);
    const daily=getTrial('E','daily',day)!;
    expect(getTrial('SSS','daily',day)).toEqual(daily);
    expect(daily.movements.join()).not.toBe(prior);
    prior=daily.movements.join();
    seen.add(prior);
  }
  expect(seen.size).toBe(9);
});
