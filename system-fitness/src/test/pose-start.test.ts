import {expect,it} from 'vitest';
import {poseStart} from '../lib/poseStart';
import {calibrationCue,counter,onePersonCue,readPose,type Frame,type Move} from '../lib/trials';
import {pose} from './labPoses';

function top(ms:number):Frame{return [ms,172,165,169,20];}
function body(){
  const landmarks=pose('climbers');
  for(const offset of [0,1])landmarks[13+offset]={x:380/640,y:344/480,visibility:.92};
  return landmarks;
}

it('selects a complete side even when the stronger side is cropped or foreshortened',()=>{
  const p=body();
  p[14].visibility=.8;
  p[15].x=0;
  expect(readPose([p],640,480,100)).toMatchObject({side:1});
  p[15]={...p[13]};
  expect(readPose([p],640,480,200)).toMatchObject({side:1});
  p[28].visibility=.2;
  expect(readPose([p],640,480,300).frame).toBeNull();
});

it('keeps the same visible side through small changes but switches after genuine loss',()=>{
  const p=body();
  p[14].visibility=.95;
  expect(readPose([p],640,480,0).side).toBe(1);
  p[14].visibility=.90;
  expect(readPose([p],640,480,125,1).side).toBe(1);
  p[14].visibility=.54;
  expect(readPose([p],640,480,250,1).side).toBe(0);
  p[13].visibility=NaN;
  expect(readPose([p],640,480,375,0).frame).toBeNull();
});

it('recognizes mirrored high push-ups in portrait and landscape without mixing sides',()=>{
  for(const [width,height] of [[640,480],[480,640],[1280,720]]){
    for(const direction of [1,-1]){
      const p=body().map(v=>({...v,x:.5+direction*(v.x-.5)*640/width,y:.5+(v.y-.6)*480/height}));
      expect(calibrationCue('push',readPose([p],width,height,125).frame)).toBe('');
    }
  }
});

it('finishes a noisy hold without a single continuous second of perfect readings',()=>{
  const align=poseStart('push');
  for(let i=0;i<=30;i++){
    const ms=i*125;
    const p=body();
    if(i%5===4)p[15].visibility=p[16].visibility=.51;
    const {frame,cue}=readPose([p],640,480,ms);
    const result=align(frame,cue,ms);
    expect(result.tracking).toBe(true);
    expect(result.ready).toBe(i===30);
  }
});

it('pauses for marginal readings on all three moves and requires a valid finish',()=>{
  for(const [move,good,edge] of [
    ['push',[170,160,170,20],[170,148,170,20]],
    ['plank',[170,90,170,10],[170,122,170,10]],
    ['squat',[175,150,175,80],[153,150,175,80]],
  ] as const){
    const align=poseStart(move);
    for(let i=0;i<24;i++)align([125*i,...good]);
    expect(align([3000,...edge])).toMatchObject({tracking:true,ready:false,elapsed:2875});
    expect(align([3125,...good]).ready).toBe(true);
  }
});

it('resets immediately for a second person or a different pose, and after loss or clock reversal',()=>{
  for(const interrupt of [
    (align:ReturnType<typeof poseStart>)=>align(null,onePersonCue,3000),
    (align:ReturnType<typeof poseStart>)=>align([3000,170,90,175,12]),
    (align:ReturnType<typeof poseStart>)=>align([3000,85,170,100,12]),
    (align:ReturnType<typeof poseStart>)=>align([3000,170,170,175,85]),
    (align:ReturnType<typeof poseStart>)=>align(null,undefined,3430),
    (align:ReturnType<typeof poseStart>)=>align(top(2000)),
  ]){
    const align=poseStart('push');
    for(let i=0;i<24;i++)align(top(i*125));
    expect(interrupt(align).progress).toBe(0);
    expect(align(top(3450)).ready).toBe(false);
  }
});

it('freezes push-up assessment setup through one brief dropout without giving time credit',()=>{
  const align=poseStart('push',3000,true);
  for(let i=0;i<24;i++)align(top(i*125));
  for(let i=24;i<30;i++)expect(align(null,undefined,i*125).elapsed).toBe(2875);
  expect(align(top(3750))).toMatchObject({elapsed:2875,ready:false});
  expect(align(top(3875)).ready).toBe(true);
  expect(align(null,onePersonCue,4000).progress).toBe(0);
  for(let i=0;i<120;i++){
    const ms=4200+i*100;
    expect(align(i%3===0?top(ms):null,undefined,ms).ready).toBe(false);
  }
});

it('rejects stale, sparse and persistently out-of-position streams',()=>{
  const stale=poseStart('push'),sparse=poseStart('push'),partial=poseStart('push');
  for(let i=0;i<120;i++){
    expect(stale(top(0)).ready).toBe(false);
    expect(sparse(i%3===0?top(i*125):null,undefined,i*125).ready).toBe(false);
    expect(partial([i*125,170,145,165,20]).ready).toBe(false);
  }
});

it('does not grant scored reps or hold time for setup tolerance',()=>{
  for(const move of ['push','plank','squat'] as Move[]){
    const score=counter(move);
    for(let i=0;i<40;i++){
      const sample:Frame=move==='squat'?[125*i,152,170,170,80]:[125*i,170,i%2?148:95,145,20];
      expect(score(sample)).toBe(0);
    }
  }
});
