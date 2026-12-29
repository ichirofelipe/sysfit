import {expect,it} from 'vitest';
import {actionFor,boxerIndex,boxingReader,boxingRun,interval,type BoxFrame} from '../lib/shadowBoxing';
import {boxer} from './boxingPoses';

const guard=(ms:number):BoxFrame=>[ms,70,70,0,0,0,0];
it.each([0,1])('scores a tracked jab up to and just beyond the image on side %i',side=>{
  for(const margin of [.005,0,-.03]){
    const read=calibrated(),play=boxingRun(side===0?3:1),{p,w}=boxer();
    const wrist=p[15+side],elbow=p[13+side];
    function sample(t:number){
      const frame=read([p],[w],480,640,2100+t).frame!;
      frame[0]=t;
      return play(frame);
    }
    elbow.y=.51;
    expect(sample(0).armed).toBe(true);
    wrist.x=side===0?.88:.12;
    expect(sample(90).hits).toBe(0);
    wrist.x=side===0?1-margin:margin;elbow.y=.37;
    expect(sample(180)).toMatchObject({hits:1,misses:0,armed:false});
    if(margin<0){
      for(let t=300;t<=2700;t+=300)expect(sample(t)).toMatchObject({hits:1,armed:false});
    }
  }
});
it('tracks a brief top crossing but requires an approach from within the frame',()=>{
  const read=calibrated(),{p,w}=boxer();
  p[13].y=.51;p[15].y=.16;
  read([p],[w],480,640,2100);
  p[13].y=.37;p[15].y=-.02;
  expect(actionFor(read([p],[w],480,640,2250).frame!)).toBe('Left');
  expect(actionFor(calibrated()([p],[w],480,640,2250).frame!)).toBe('Moving');
});
it.each(['far','stale','hidden wrist','hidden elbow','no lift','opposite side','no approach'])(
  'rejects a clipped fist with insufficient evidence (%s)',reason=>{
    const read=calibrated(),{p,w}=boxer();
    p[13].y=.51;
    p[15].x=reason==='no approach'?.64:.88;
    read([p],[w],480,640,2100);
    p[15].x=reason==='far'?1.09:reason==='opposite side'?-.02:1.03;
    if(reason!=='no lift')p[13].y=.37;
    if(reason==='hidden wrist')p[15].visibility=.12;
    if(reason==='hidden elbow')p[13].visibility=.12;
    const result=read([p],[w],480,640,reason==='stale'?2350:2250);
    expect(actionFor(result.frame!)).toBe('Moving');
    expect(result.hint).toContain('Step back');
  });
it('keeps both fists in view for calibration and allows a duck past the boundary',()=>{
  const {p,w}=boxer();
  p[15].x=.995;
  expect(boxingReader()([p],[w],480,640,0).hint).toContain('Show both hands');
  const read=calibrated();
  p[13].y=.51;
  read([p],[w],480,640,2100);
  p.forEach(point=>point.y+=.145);
  p[15].x=1.02;p[13].y=.50;
  expect(actionFor(read([p],[w],480,640,2250).frame!)).toBe('Duck');
});

it.each([0,1])('captures a quick front jab on side %i even with little estimated depth',side=>{
  const read=calibrated(),{p,w}=boxer();
  const elbow=p[13+side],fist=p[15+side];
  elbow.y=.51;fist.y=.35;
  const see=(ms:number)=>actionFor(read([p],[w],480,640,ms).frame!);
  expect(see(2100)).toBe('Guard');
  fist.y=.27;
  expect(see(2140)).toBe('Guard'); // a wrist flick alone
  elbow.y=.37;
  expect(see(2180)).toBe(side===0?'Left':'Right');
  expect(see(2550)).not.toBe(side===0?'Left':'Right');
});
it.each(['Left','Right'])('ignores a spurious depth spike on the low guard hand during a %s punch',move=>{
  const read=calibrated(),{p,w}=boxer('Mixed');
  const guardSide=move==='Left'?1:0;
  p[13+guardSide].y=.5;
  p[15+guardSide].y=.42;
  expect(actionFor(read([p],[w],480,640,2100).frame!)).toBe(move);
  p[15+guardSide].y=.34;
  p[15+guardSide].visibility=.4;
  expect(actionFor(read([p],[w],480,640,2150).frame!)).toBe(move);
  p[15+guardSide].visibility=.98;
  p[13+guardSide].y=.35;
  expect(actionFor(read([p],[w],480,640,2200).frame!)).toBe('Mixed');
});
it.each(['Left','Right'])('re-arms from a lower bent guard and retains the first wrist position for %s',move=>{
  const read=calibrated(),play=boxingRun(move==='Left'?3:1);
  const {p,w}=boxer();
  for(const i of [0,1]){
    p[13+i].y=.51;
    p[15+i].y=.44;
  }
  function sample(t:number){
    const frame=read([p],[w],480,640,2100+t).frame!;
    frame[0]=t;
    return play(frame);
  }
  expect(sample(0).armed).toBe(true);
  const side=move==='Left'?0:1;
  p[13+side].y=.42;
  p[15+side].y=.34;
  expect(sample(170)).toMatchObject({hits:1,misses:0});
});
it('re-arms for a second duck when a folded fist drifts forward in depth',()=>{
  const read=calibrated();
  const {p,w}=boxer();
  const play=boxingRun(2);
  function see(ms:number){
    const frame=read([p],[w],480,640,2100+ms).frame!;
    frame[0]=ms;
    return play(frame);
  }
  expect(see(0).target).toBe('Duck');
  p.forEach(point=>point.y+=.14);
  expect(see(250).hits).toBe(1);
  p.forEach(point=>point.y-=.14);
  p[13].y=.50;p[15].y=.34;
  w[13]={x:0,y:.19,z:-.16};
  w[15]={x:0,y:0,z:-.32};
  for(let ms=500;ms<=2500;ms+=250)expect(see(ms).armed).toBe(true);
  p.forEach(point=>point.y+=.14);
  expect(see(2750)).toMatchObject({hits:2,misses:0});
});
it('recognizes a duck after a punch when both wrists return to a low guard',()=>{
  const read=calibrated(),low=boxer();
  for(const i of [0,1]){
    low.p[13+i].y=.51;low.p[15+i].y=.43;
  }
  const guard=read([low.p],[low.w],480,640,2100).frame!;
  expect(actionFor(guard)).toBe('Guard');
  const {p,w}=boxer('Duck');
  p[15].visibility=p[16].visibility=.1;
  expect(actionFor(read([p],[w],480,640,2300).frame!)).toBe('Duck');
});
it('keeps the simultaneous lift and reach when the elbow dips slightly during a fast jab',()=>{
  const read=calibrated(),{p,w}=boxer();
  p[13].y=.48;p[15].x=.58;
  read([p],[w],480,640,2100);
  p[13].y=.5;p[15].x=.70;
  read([p],[w],480,640,2180);
  p[13].y=.395;p[15].x=.71;
  expect(actionFor(read([p],[w],480,640,2260).frame!)).toBe('Left');
});
it('rejects slow arm lifts and recognizes a fast duck when the hips are unreliable',()=>{
  const read=calibrated(),{p,w}=boxer();
  p[13].y=.51;
  read([p],[w],480,640,2100);
  p[13].y=.36;p[15].x=.48;
  expect(actionFor(read([p],[w],480,640,2550).frame!)).not.toBe('Left');
  p[0].y+=.14;p[11].y+=.07;p[12].y+=.07;
  expect(actionFor(read([p],[w],480,640,2650).frame!)).toBe('Duck');
});
it('consolidates nested outlines at one face and refuses distinct people',()=>{
  const {p}=boxer();
  const small=p.map(point=>({...point,x:.50+(point.x-.50)*.6}));
  expect(boxerIndex([small,p],480,640)).toBe(1);
  small[0].x+=.25;
  expect(boxerIndex([small,p],480,640)).toBe(-1);
  expect(boxerIndex([small,p],480,640,true)).toBe(-1);
  small[11].x=.72;small[12].x=.76;
  expect(boxerIndex([small,p],480,640)).toBe(-1);
  small[11].y=small[12].y=.23;
  small[23].y=small[24].y=.25;
  expect(boxerIndex([small,p],480,640)).toBe(1);
});
it.each([5,9,12,24,30])('recognizes a single sampled jab, duck and mirrored sides at %i fps',fps=>{
  const read=boxingReader();
  let t=0;
  function see(move:string){
    const {p,w}=boxer(move);
    const value=read([p],[w],480,640,t);
    t+=Math.round(1000/fps);
    return value;
  }
  while(t<2000)expect(see('Guard').frame).toBeNull();
  for(const move of ['Guard','Left','Guard','Right','Guard','Duck','Mixed'])
    expect(actionFor(see(move).frame!)).toBe(move);
});
it('does not score hidden hands, a second person, or nodding',()=>{
  const read=boxingReader(),{p,w}=boxer();
  for(let i=0;i<=20;i++)read([p],[w],480,640,i*100);
  p[0].y+=.16;
  expect(actionFor(read([p],[w],480,640,2100).frame!)).not.toBe('Duck');
  p[15].visibility=.12;
  expect(actionFor(read([p],[w],480,640,2200).frame!)).toBe('Moving');
  const other=p.map(point=>({...point,x:point.x+.25}));
  expect(read([p,other],[w,w],480,640,2300).frame).toBeNull();
});

function calibrated(){
  const read=boxingReader(),{p,w}=boxer();
  for(let t=0;t<=2000;t+=100)read([p],[w],480,640,t);
  return read;
}

it.each(['Left','Right'])('recognizes a %s jab with the punching elbow and opposite fist obscured',move=>{
  const read=calibrated(),{p,w}=boxer(move);
  const side=move==='Left'?0:1;
  p[13+side].visibility=.1;
  p[16-side].visibility=.1;
  w[13+side].z=NaN;
  w[15+side].z=-.47;
  expect(actionFor(read([p],[w],480,640,2100).frame!)).toBe(move);
  p[15+side].visibility=.05;
  expect(read([p],[w],480,640,2200).frame).toBeNull();
});

it('uses available forward reach from a high guard and rejects a sideways extension',()=>{
  const read=boxingReader(),{p,w}=boxer();
  w[13]={x:0,y:.20,z:-.12};
  w[15]={x:0,y:.01,z:-.30};
  for(let t=0;t<=2000;t+=100)read([p],[w],480,640,t);
  w[13]={x:0,y:0,z:-.21};
  w[15]={x:0,y:0,z:-.44};
  expect(actionFor(read([p],[w],480,640,2100).frame!)).toBe('Left');
  w[13]={x:.2,y:0,z:-.15};
  w[15]={x:.4,y:0,z:-.30};
  expect(actionFor(read([p],[w],480,640,2200).frame!)).toBe('Moving');
});

it('tracks a sustained duck with hands and hips out of frame and no world coordinates',()=>{
  const read=calibrated(),{p}=boxer('Duck');
  for(const i of [13,14,15,16,23,24])p[i].y=1.02;
  for(let t=2100;t<=3600;t+=100)
    expect(actionFor(read([p],undefined,480,640,t).frame!)).toBe('Duck');
  p[0].y=.22;
  expect(read([p],undefined,480,640,3700).frame).toBeNull();
  const {p:guard,w}=boxer();
  expect(actionFor(read([guard],[w],480,640,3800).frame!)).toBe('Guard');
});
it('still measures the head drop when the guard hides the nose, but requires face evidence',()=>{
  const read=calibrated(),{p,w}=boxer('Duck');
  p[0].visibility=.1;
  expect(actionFor(read([p],[w],480,640,2100).frame!)).toBe('Duck');
  p[2].visibility=p[5].visibility=.1;
  expect(actionFor(read([p],[w],480,640,2200).frame!)).not.toBe('Duck');
});
it('counts a bent forward jab but ignores the same arm angle without a thrust',()=>{
  const read=calibrated(),{p,w}=boxer();
  w[13]={x:0,y:.125,z:-.21};
  w[15]={x:0,y:0,z:-.42};
  expect(actionFor(read([p],[w],480,640,2100).frame!)).toBe('Left');
  w[13]={x:.15,y:.125,z:-.14};
  w[15]={x:.30,y:0,z:-.28};
  expect(actionFor(read([p],[w],480,640,2200).frame!)).not.toBe('Left');
});
it('requires guard again, rejects a wrong hand once, and stops at exactly three misses',()=>{
  const play=boxingRun(3);
  expect(play(guard(0)).target).toBe('Left');
  const right=(t:number):BoxFrame=>[t,75,160,0,90,0,0];
  expect(play(right(250))).toMatchObject({hits:0,misses:1,feedback:'Wrong move'});
  let state;
  for(let t=500;t<8000;t+=250){
    state=play(right(t));
    if(state.over)break;
  }
  expect(state).toMatchObject({over:true,hits:0,misses:3,elapsed:interval(0)+interval(1)+interval(2)});
  expect(()=>play(guard(9000))).toThrow();
});
it('accelerates without asking for rapid repeated flashes, rejects anticipation and stale frames',()=>{
  expect(interval(20)).toBeLessThan(interval(0));
  expect(interval(80)).toBeLessThan(interval(20));
  expect(interval(5000)).toBeGreaterThanOrEqual(750);
  const play=boxingRun(1);
  play(guard(0));
  expect(play([100,70,160,0,80,0,0]).feedback).toBe('Too early');
  expect(()=>play(guard(800))).toThrow(/interrupted/);
});
