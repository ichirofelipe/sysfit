import {expect,it} from 'vitest';
import {frontPushReader} from '../lib/frontPush';
import {poseStart} from '../lib/poseStart';
import {counter,readPose} from '../lib/trials';
import {poseReader,edgeCue} from '../lib/posePipeline';
import {cameraHeadline} from '../lib/cameraCoach';

// Front camera, 480 x 640. The legs overlap the torso in the image.
function frontPose(low=false){
  const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:.99,presence:.99}));
  const w=Array.from({length:33},()=>({x:0,y:0,z:0}));
  for(const offset of [0,1]){
    const sign=offset?-1:1;
    function joint(index:number,x:number,y:number,X:number,Y:number,Z:number,v=.99){
      p[index+offset]={x:.5+sign*x,y,visibility:v,presence:.99};
      w[index+offset]={x:sign*X,y:Y,z:Z};
    }
    joint(11,.19,low ? .64 : .30,.18,-.15,-.5);
    joint(13,low ? .35 : .20,low ? .60 : .53,low ? .4 : .20,low ? -.15 : .1,-.5);
    joint(15,.22,.76,.22,low ? .03 : .35,-.5);
    joint(23,.11,.54,.11,0,0);
    joint(25,.10,.62,.1,.1,.35,low ? .04 : .62);
    joint(27,.09,.69,.09,.2,.70,low ? .03 : .18);
    joint(31,.09,.72,.09,.28,.70,low ? .02 : .28);
  }
  return {p,w};
}

it.each([false,true])('accepts a high front push-up despite weak ankle visibility and counts only returns, mirrored=%s',mirror=>{
  const reader=frontPushReader(),align=poseStart('push'),count=counter('push');
  let ms=0;
  function tick(low=false){
    const {p,w}=frontPose(low);
    if(mirror){p.forEach(v=>v.x=1-v.x);w.forEach(v=>v.x=-v.x);}
    expect(readPose([p],480,640,ms).frame).toBeNull();
    const sample=reader(p,w,480,640,ms);
    ms+=125;
    expect(sample?.frame).toBeTruthy();
    return sample!.frame!;
  }
  for(let i=0;i<=24;i++)expect(align(tick()).ready).toBe(i===24);
  for(let i=0;i<2;i++){
    for(let j=0;j<5;j++)expect(count(tick())).toBe(i);
    for(let j=0;j<4;j++)expect(count(tick(true))).toBe(i);
    expect(count(tick())).toBe(i+1);
  }
});

it.each([0,1])('keeps counting with moving face landmarks and one occluded hip on side %s',side=>{
  const read=poseReader(true),score=counter('push');
  function tick(ms:number,low=false){
    const {p,w}=frontPose(low);
    for(let j=0;j<11;j++){
      p[j].visibility=low ? .01 : .98;
      w[j].z=low?-1.2:-.5;
      p[j].y=low ? .65 : .1;
    }
    if(low)p[23+side].visibility=.12;
    const {frame,cue}=read([p],[w],480,640,ms);
    expect(frame,cue).toBeTruthy();
    return score(frame!);
  }
  for(let j=0;j<4;j++){
    expect(tick(j*1250)).toBe(j);
    expect(tick(j*1250+500,true)).toBe(j);
    expect(tick(j*1250+1000)).toBe(j+1);
  }
  for(const index of [13,15,24]){
    const {p,w}=frontPose(true);
    p[23].visibility=p[index].visibility=.05;
    expect(read([p],[w],480,640,4900+index)).toEqual(expect.objectContaining({frame:null}));
  }
});

it.each([.07,.19,.31])('counts a tucked push-up with hand offset %s and one obscured elbow',spacing=>{
  const read=poseReader(true,'push'),score=counter('push');
  function tick(ms:number,down=false,kneeling=false){
    const {p,w}=frontPose(down);
    for(const j of [0,1]){
      const sign=j?-1:1;
      p[15+j].x=.5+sign*spacing;
      p[13+j].x=.5+sign*.17;
      w[15+j].x=sign*spacing;
      w[13+j].x=sign*(.18+spacing)/2;
      if(down){
        w[13+j].z=-.31;w[13+j].y=-.03;
        w[15+j].y=.14;
        p[13].visibility=.15;
      }
    }
    if(kneeling){w[27].y=-.1;p[25].visibility=p[27].visibility=.99;}
    const {frame,cue}=read([p],[w],480,640,ms);
    expect(frame,cue).toBeTruthy();
    return score(frame!);
  }
  expect(tick(0)).toBe(0);
  expect(tick(500,true)).toBe(0);
  expect(tick(1000)).toBe(1);
  tick(1500,true);
  tick(1650,true,true);
  expect(tick(2000)).toBe(1);
});

it('times a front forearm plank and rejects straight arms, missing legs and a visible knee break',()=>{
  const read=poseReader(false,'plank'),score=counter('plank'),align=poseStart('plank');
  const {p,w}=frontPose();
  for(const j of [0,1]){
    w[13+j].x=w[11+j].x;
    w[15+j].y=w[13+j].y;
    w[15+j].z=-.75;
  }
  const tick=(ms:number)=>read([p],[w],480,640,ms).frame;
  for(let i=0;i<=24;i++)expect(align(tick(i*125)).ready).toBe(i===24);
  for(let i=0;i<=40;i++)expect(score(tick(3125+125*i)!)).toBe(Math.floor(i/8));
  w[27].y=-.12;
  expect(tick(8250)![1]).toBeLessThan(150);
  p[27].presence=.2;
  expect(tick(8375)).toBeNull();
  const high=frontPose();
  expect(read([high.p],[high.w],480,640,8500).frame).toBeNull();
});

it('counts full front squats without needing wrists and ignores a partial bend',()=>{
  const read=poseReader(false,'squat'),score=counter('squat');
  const tick=(ms:number,depth=0)=>{
    const {p,w}=frontPose();
    for(const j of [0,1]){
      p[13+j].visibility=p[15+j].visibility=0;
      p[27+j].visibility=.99;
      w[11+j].y=-.5;w[11+j].z=-depth*.35;
      w[25+j].y=.4-depth*.37;w[25+j].z=-depth*.4;
      w[27+j].y=w[25+j].y+.4;w[27+j].z=w[25+j].z+.06;
    }
    const {frame,cue}=read([p],[w],480,640,ms);
    expect(frame,cue).toBeTruthy();
    return score(frame!);
  };
  expect(tick(0)).toBe(0);
  tick(500,.23);
  expect(tick(1000)).toBe(0);
  for(let i=1;i<=5;i++){
    tick(1000*i+500,1);
    expect(tick(1000*i+1000)).toBe(i);
  }
});

it('uses the full body slope from the floor and preserves a rep through transient depth noise',()=>{
  const read=frontPushReader(),count=counter('push');
  const high=frontPose(),low=frontPose(true),flicker=frontPose(true);
  for(const j of [0,1]){
    high.w[11+j].y=-.34;
    high.w[13+j].y=-.07;
    high.w[15+j].y=.20;
    flicker.w[27+j].y=-.33; // ~113° at the knee, beyond the mild occlusion tolerance
  }
  const tick=(pose:ReturnType<typeof frontPose>,ms:number)=>read(pose.p,pose.w,480,640,ms)?.frame;
  const start=tick(high,0)!;
  expect(start[4]).toBeLessThanOrEqual(30);
  count(start);
  count(tick(high,180)!);
  count(tick(low,540)!);
  expect(tick(flicker,610)).toBeNull();
  expect(count(tick(high,1000)!)).toBe(1);
  count(tick(low,1400)!);
  const broken=tick(flicker,1600)!;
  expect(broken[1]).toBeLessThan(150);
  count(broken);
  expect(count(tick(high,2010)!)).toBe(1);
});

it('requires visible arms, leg evidence and plausible depth at setup',()=>{
  for(const breakPose of [
    ({p})=>{p[16].visibility=.20;},
    ({p})=>{p[15].x=-.2;},
    ({p})=>{p[25].presence=p[26].presence=.3;},
    ({p})=>{p[27].y=p[28].y=1.2;},
    ({w})=>{w[27].z=w[28].z=.25;},
    ({w})=>{w[25].z=NaN;},
    ({w})=>{w[11].z=w[12].z=0;},
  ] as ((pose:ReturnType<typeof frontPose>)=>void)[]){
    const body=frontPose();
    breakPose(body);
    expect(frontPushReader()(body.p,body.w,480,640,0)?.frame).toBeFalsy();
  }
});

it('rejects a low start, arm curls, long gaps and moving hands during descent',()=>{
  const top=frontPose(),bottom=frontPose(true),reader=frontPushReader();
  expect(reader(bottom.p,bottom.w,480,640,0)?.frame).toBeNull();
  expect(reader(top.p,top.w,480,640,100)?.frame).toBeTruthy();
  expect(reader(top.p,bottom.w,480,640,400)?.frame).toBeNull();
  const shifted=frontPose(true);
  shifted.p[15].x=.94;
  expect(reader(shifted.p,shifted.w,480,640,600)?.frame).toBeNull();
  expect(reader(bottom.p,bottom.w,480,640,1600)?.frame).toBeNull();
});

it('preserves the measured top through depth flicker and a partially hidden descent',()=>{
  const top=frontPose(),bottom=frontPose(true),glitch=frontPose(true);
  const read=frontPushReader(),count=counter('push');
  const sample=(body:ReturnType<typeof frontPose>,ms:number)=>read(body.p,body.w,480,640,ms)?.frame;
  count(sample(top,0)!);
  glitch.w[11].z=glitch.w[12].z=0;
  expect(sample(glitch,166)).toBeNull();
  expect(read(undefined,undefined,480,640,332)).toBeUndefined();
  bottom.p[13].visibility=.35;
  bottom.p[23].visibility=.4;
  bottom.w[27].z=.37;
  const down=sample(bottom,498)!;
  expect(down[2]).toBeLessThanOrEqual(105);
  expect(count(down)).toBe(0);
  expect(count(sample(top,996)!)).toBe(1);
  // A clearly visible leg folding up must not be ignored.
  bottom.p[27].visibility=.9;
  expect(sample(bottom,1200)).toBeNull();
  bottom.p[27].visibility=.04;
  bottom.w[28].z=.37;
  expect(sample(bottom,1400)).toBeNull();
});

it('rejects uncertain arms, vertically moving wrists and stale references even with frequent bad frames',()=>{
  const top=frontPose(),bottom=frontPose(true),read=frontPushReader();
  read(top.p,top.w,480,640,0);
  bottom.p[16].y=.60;
  expect(read(bottom.p,bottom.w,480,640,300)?.frame).toBeNull();
  bottom.p[16].y=.76;
  bottom.p[13].visibility=.33;
  bottom.p[13].presence=.25;
  expect(read(bottom.p,bottom.w,480,640,600)?.frame).toBeNull();
  bottom.p[13].visibility=.99;
  bottom.p[13].presence=.99;
  expect(read(bottom.p,bottom.w,480,640,901)?.frame).toBeNull();
});

it('smooths a single weak knee dip but immediately reports a sustained or visible bend',()=>{
  const read=frontPushReader(),top=frontPose(),low=frontPose(true),bent=frontPose(true);
  read(top.p,top.w,480,640,0);
  bent.w[27].y=bent.w[28].y=-.01;
  read(low.p,low.w,480,640,300);
  read(low.p,low.w,480,640,400);
  expect(read(bent.p,bent.w,480,640,500)?.frame?.[1]).toBeGreaterThan(150);
  expect(read(bent.p,bent.w,480,640,600)?.frame?.[1]).toBeLessThan(150);
  read(low.p,low.w,480,640,700);
  read(low.p,low.w,480,640,800);
  bent.p[25].visibility=bent.p[26].visibility=.98;
  expect(read(bent.p,bent.w,480,640,900)?.frame?.[1]).toBeLessThan(150);
});

it('discards a partial rep across a long practice dropout and retains completed reps',()=>{
  const score=counter('push');
  const tick=(ms:number,elbow:number)=>score([ms,170,elbow,172,18]);
  tick(0,170);tick(500,85);
  expect(tick(1000,165)).toBe(1);
  tick(1550,90);
  expect(tick(2451,165)).toBe(1);
  tick(3000,90);
  expect(tick(3500,165)).toBe(2);
});

it('corrects floor camera pitch from both planted hands, and counts repeated descents and returns',()=>{
  const read=poseReader(true),score=counter('push'),align=poseStart('push');
  function tick(ms:number,low=false){
    const {p,w}=frontPose(low);
    // Rotate the camera, leaving all joint angles unchanged.
    for(const m of w){
      const rad=.34;
      [m.y,m.z]=[m.y*Math.cos(rad)+m.z*Math.sin(rad),m.z*Math.cos(rad)-m.y*Math.sin(rad)];
    }
    for(const j of [27,28])p[j].visibility=.65;
    const value=read([p],[w],480,640,ms);
    expect(value.frame,value.cue).not.toBeNull();
    return value.frame!;
  }
  for(let i=0;i<=24;i++)expect(align(tick(i*125)).ready).toBe(i===24);
  for(let j=0;j<6;j++){
    const at=3200+j*1300;
    expect(score(tick(at))).toBe(j);
    expect(score(tick(at+500,true))).toBe(j);
    expect(score(tick(at+1000))).toBe(j+1);
  }
});

it('keeps a return through brief occlusion only after a real top and rejects cropped wrists',()=>{
  const read=frontPushReader(),top=frontPose(),bottom=frontPose(true),hidden=frontPose();
  hidden.p[25].visibility=hidden.p[26].visibility=.1;
  expect(read(hidden.p,hidden.w,480,640,0)?.frame).toBeNull();
  expect(read(top.p,top.w,480,640,125)?.frame).toBeTruthy();
  expect(read(bottom.p,bottom.w,480,640,625)?.frame).toBeTruthy();
  expect(read(hidden.p,hidden.w,480,640,1125)?.frame).toBeTruthy();
  hidden.p[15].y=1.1;
  expect(read(hidden.p,hidden.w,480,640,1300)?.frame).toBeNull();
});

it('distinguishes distance, angle and rep directions in the large camera cue',()=>{
  const {p}=frontPose();
  p[15].y=p[16].y=1.02;
  expect(cameraHeadline(edgeCue(p,true,false)!)).toBe('Too close');
  p[15].y=.83;
  expect(cameraHeadline(edgeCue(p,true,false)!)).toBe('Tilt down');
  const tiny=frontPose().p.map(q=>({...q,x:.5+q.x*.09,y:.5+q.y*.09}));
  expect(cameraHeadline(edgeCue(tiny,true,false,480,640)!)).toBe('Too far');
  const cues:string[]=[];
  const score=counter('push',s=>cues.push(cameraHeadline(s)));
  score([0,170,165,170,10]);
  score([300,170,114,170,10]);
  score([500,170,85,170,10]);
  expect(score([900,170,160,170,10])).toBe(1);
  expect(cues).toEqual(['Lower down','More depth','Push up','Lower down']);
});
