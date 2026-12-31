import {angle,type Pixel,type World} from './frontPush';

// Camera evidence only. Time, two elbow angles, two wrist advances, head
// and shoulder drop, body drop. Distances are percentages of calibrated size.
type BasicFrame=[number,number,number,number,number,number,number];
// Phase 79 adds the elbow rise and wrist excursion for each arm over
// the last 320 ms, plus independent head drop. All are torso percentages.
export type BoxFrame=BasicFrame|[...BasicFrame,number,number,number,number,number];
export const actions=['Left','Right','Duck'] as const;
export type Action=typeof actions[number];
export const interval=(round:number)=>750+Math.floor(41250/(25+round));
export const nextSeed=(seed:number)=>seed*48271%2147483647;

// A front-facing fist can hide the forearm. Measure elbow rise and
// wrist displacement together, relative to the same shoulder.
const jab=(angle:number,rise:number,travel:number)=>angle>=35 &&
  ((rise>=20 && travel>=15) || (rise>=14 && travel>=28) ||
   (rise>=30 && travel>=8) || (angle>=90 && rise>=14 && travel>=16));

export function actionFor([,l,r,a,b,d,h,le=0,lw=0,re=0,rw=0,head=0]:BoxFrame){
  const left=l>=138 && a>=42 || l>=115 && a>=78 || d<14 && jab(l,le,lw);
  const right=r>=138 && b>=42 || r>=115 && b>=78 || d<14 && jab(r,re,rw);
  const duck=d>=31 && h>=15 || d>=17 && head>=33;
  if(Number(left)+Number(right)+Number(duck)>1)return 'Mixed';
  if(duck)return 'Duck';
  if(left)return 'Left';
  if(right)return 'Right';
  if(l>=20 && r>=20 && l<=126 && r<=126 && a<31 && b<31 && le<12 && re<12 && Math.abs(d)<=18 && Math.abs(h)<=20)return 'Guard';
  return 'Moving';
}

// The same deterministic schedule and decisions are replayed on the server.
// At most one decision per window. A held punch cannot clear another signal.
export function boxingRun(initial:number){
  let seed=initial,round=0,start=0,hits=0,misses=0,armed=false,resolved=false,feedback='';
  let last=-1,ended=-1;
  function miss(reason:string,ms:number){
    resolved=true;feedback=reason;
    if(++misses===3)ended=ms;
  }
  return (frame:BoxFrame)=>{
    const ms=frame[0];
    if(ended>=0 || ms<=last || (last<0?ms!==0:ms-last>600))throw Error('Tracking interrupted. Please try again.');
    last=ms;
    const end=start+interval(round);
    if(ms>=end){
      if(!resolved)miss('Too slow',end);
      if(ended<0){
        seed=nextSeed(seed);round++;start=end;resolved=false;feedback='';
      }
    }
    const target=actions[seed%3];
    const action=actionFor(frame);
    if(action==='Guard')armed=true;
    else if(action!=='Moving'){
      if(armed && !resolved){
        if(ms-start<120)miss('Too early',ms);
        else if(action!==target)miss('Wrong move',ms);
        else{hits++;feedback='Hit';resolved=true;}
      }
      armed=false;
    }
    return {round,target,feedback,hits,misses,resolved,armed,elapsed:ended<0?ms:ended,
      left:Math.max(0,start+interval(round)-ms),over:ended>=0};
  };
}
export type BoxState=ReturnType<ReturnType<typeof boxingRun>>;

const distance=(a:World,b:World)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const bounded=(n:number)=>Math.max(-200,Math.min(200,Math.round(n)));
const average=(before:number,now:number)=>before+.15*(now-before);

// A fist aimed at the camera can completely cover the elbow. Use the
// calibrated lengths and observed shoulder-to-wrist distance in that case.
function extension(upper:number,lower:number,length:number){
  const cos=(upper*upper+lower*lower-length*length)/(2*upper*lower);
  return Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI;
}

type Arm={upper:number;lower:number;reach:number;depth?:number};
type Base={side:number;head:number;eyes?:number;shoulder:number;hips:number[];size:number;span:number;arms:Arm[]};

// A fast fist sometimes produces two nested skeletons on the same face.
// Only consolidate coincident heads with overlapping shoulder spans.
// Ambiguous or spatially distinct people never supply a scored frame.
export function boxerIndex(poses:Pixel[][],width:number,height:number,privatePlay=false){
  if(poses.length===1)return 0;
  if(poses.length!==2)return -1;
  const torso=poses.map(p=>{
    if(![0,11,12].every(i=>p[i] && (p[i].visibility??0)>.65))return;
    return {x:p[0].x,y:p[0].y,mid:(p[11].x+p[12].x)/2,span:Math.abs(p[11].x-p[12].x)};
  });
  const [a,b]=torso;
  if(!a || !b)return -1;
  const span=Math.max(a.span,b.span);
  // A fist can appear as a tiny sideways body with its "hips" at
  // the player's chin. In official play require that geometry too.
  const primary=b.span>a.span?1:0,small=poses[1-primary],face=poses[primary][0];
  if(span>=.2 && Math.min(a.span,b.span)<span*.4 &&
    Math.abs(a.x-b.x)<span*1.2 && Math.abs(a.y-b.y)*height<width*span*.65){
    if(privatePlay)return primary;
    if(small[23] && small[24]){
      const hipX=(small[23].x+small[24].x)/2,hipY=(small[23].y+small[24].y)/2;
      const dy=Math.abs(hipY-(small[11].y+small[12].y)/2)*height/width;
      if(dy<span*.28 && Math.abs(hipX-face.x)<span*.3 &&
        Math.abs(hipY-face.y)*height/width<span*.32 && Math.abs(hipX-small[0].x)>span*.45)return primary;
    }
  }
  if(span<.12 || Math.hypot(a.x-b.x,(a.y-b.y)*height/width)>span*.19 ||
    Math.abs(a.mid-b.mid)>span*.32)return -1;
  return primary;
}

// Unmirrored input. Lock the user's left to the right of the raw image at
// calibration, so a turning shoulder can't switch the requested hand.
export function boxingReader(motion=true,privatePlay=false,guardMs=2000){
  type Sample={ms:number;elbow:number;x:number;y:number;imageX:number;imageY:number};
  const history:Sample[][]=[[],[]];
  let base:Base|undefined,first=-1,last=-1,ready=false;
  return (poses:Pixel[][],world:World[][]|undefined,w:number,h:number,ms:number)=>{
    function lost(hint:string){
      if(!ready && (ms-last>300 || poses.length>1)){base=undefined;first=-1;}
      return {hint,frame:null,progress:0};
    }
    if(!poses.length)return lost('Step into view');
    const index=boxerIndex(poses,w,h,privatePlay);
    if(index<0)return lost('One person only');
    const p=poses[index],v=world?.[index];
    const visible=(i:number)=>{
      const point=p[i];
      if(!point)return false;
      // Keep the setup margin, but use the entire image for a moving arm.
      const inside=ready && i>=13 && i<=16
        ? point.x>=0 && point.x<=1 && point.y>=0 && point.y<=1
        : point.x>.01 && point.x<.99 && point.y>.01 && point.y<.99;
      return inside &&
        ((point.visibility??0)>=.48 || (ready && (point.visibility??0)>=.30 && (point.presence??0)>=.94));
    };
    const spatial=(i:number)=>v?.[i] && Number.isFinite(v[i].x+v[i].y+v[i].z);
    if(!visible(11) || !visible(12))return lost('Center your shoulders');
    const shoulder=(p[11].y+p[12].y)/2,span=Math.abs(p[11].x-p[12].x);
    const eyes=visible(2) && visible(5)?(p[2].y+p[5].y)/2:undefined;
    const side=base?.side??(p[11].x>p[12].x?0:1);
    const arms=[side,1-side];
    // MediaPipe image depth uses image width as its scale. Normalize to
    // the calibrated torso to compare phones with different aspect ratios.
    const depth=(i:number,size:number)=>{
      const z=(index:number)=>(p[index] as Pixel & {z?:number})?.z;
      const value=(Number(z(11+i))-Number(z(15+i)))*w/(size*h);
      return Number.isFinite(value)?value:undefined;
    };
    if(!ready){
      if(![0,23,24].every(visible))return lost('Show your head and hips');
      if(![13,14,15,16].every(visible))return lost('Show both hands and elbows');
      if(!v || ![11,12,13,14,15,16].every(spatial))return lost('Turn toward the camera');
      const hips=[p[23].y,p[24].y],size=(hips[0]+hips[1])/2-shoulder;
      if(size<.13 || span*w<.12*Math.min(w,h))return lost('Move closer and face forward');
      if(span*w<size*h*.42 || Math.abs(v[11].z-v[12].z)>.22)return lost('Face the camera');
      const measurements=arms.map(i=>({
        upper:distance(v[11+i],v[13+i]),lower:distance(v[13+i],v[15+i]),
        reach:v[11+i].z-v[15+i].z,depth:depth(i,size),
      }));
      if(arms.some((i,j)=>{
        const n=angle(v[11+i],v[13+i],v[15+i]);
        return p[15+i].y>=shoulder+.4*size || !(n>=20 && n<=126) || measurements[j].reach>.45;
      }))return lost('Hands up · Bend both elbows');
      // Hip estimates can jitter under a loose shirt during a steady guard.
      // Keep the shoulder stability check while tolerating modest size noise.
      if(!base || ms-last>300 || Math.abs(base.shoulder-shoulder)>.1*size || Math.abs(base.size-size)>.18*base.size){
        first=ms;
        base={head:p[0].y,eyes,shoulder,hips,size,span,side,arms:measurements};
      }else{
        for(const i of [0,1]){
          const ref=base.arms[i],now=measurements[i];
          for(const k of ['upper','lower','reach'] as const)ref[k]=average(ref[k],now[k]);
          if(ref.depth!==undefined && now.depth!==undefined)ref.depth=average(ref.depth,now.depth);
          base.hips[i]=average(base.hips[i],hips[i]);
        }
        base.shoulder=average(base.shoulder,shoulder);
        base.head=average(base.head,p[0].y);
        if(eyes!==undefined)base.eyes=average(base.eyes??eyes,eyes);
        base.size=average(base.size,size);
      }
      last=ms;
      if(ms-first<guardMs)return {hint:'Hold your guard',frame:null,progress:(ms-first)/guardMs};
      ready=true;
    }
    const ref=base!;
    if(span<ref.span*.42 || span>ref.span*1.7)return lost('Face the camera');
    const drop=(delta:number)=>bounded(delta*100/ref.size);
    const torso=shoulder-ref.shoulder;
    const head=visible(0)?p[0].y-ref.head:
      eyes!==undefined && ref.eyes!==undefined?eyes-ref.eyes:undefined;
    const hips=[0,1].filter(i=>visible(23+i)).map(i=>p[23+i].y-ref.hips[i]);
    // During a duck the hips can cross the bottom edge. In that case require
    // the face and BOTH shoulders to descend, even with both arms obscured.
    const body=hips.length?hips.reduce((x,y)=>x+y,0)/hips.length:
      Math.min(p[11].y,p[12].y)-ref.shoulder;
    const descent=head===undefined?Math.min(0,torso):Math.min(head,torso);
    // A tracked wrist may briefly cross the side or top of the image at
    // full reach. Only follow a recent approach to that same edge. Never
    // use an out-of-frame estimate to set guard, depth or motion history.
    const clipped=arms.some(i=>p[15+i] && (p[15+i].x<0 || p[15+i].x>1 || p[15+i].y<0));
    const edgeHint='Step back · Keep fists in view';
    const crossing=arms.map((i,j)=>{
      const hand=p[15+i],prior=history[j].at(-1);
      if(!clipped || !motion || !prior || ms-prior.ms>220 || !hand || !visible(13+i) || !spatial(13+i) ||
        (hand.visibility??0)<.48 || (hand.presence??1)<.5 || drop(descent)>=14)return false;
      if(hand.y<0)return hand.y>=-.05 && hand.x>=0 && hand.x<=1 && prior.imageY<=.20;
      return hand.y<=1 && (j===0
        ? hand.x>1 && hand.x<=1.05 && prior.imageX>=.80
        : hand.x<0 && hand.x>=-.05 && prior.imageX<=.20);
    });
    function arm(i:number,j:number){
      if(!v || (!visible(15+i) && !crossing[j]) || !spatial(11+i) || !spatial(15+i) ||
        p[15+i].y>shoulder+.45*ref.size)return [0,0];
      const start=ref.arms[j],s=v[11+i],wrist=v[15+i];
      const length=start.upper+start.lower;
      const observed=visible(13+i) && spatial(13+i)?angle(s,v[13+i],wrist):NaN;
      const image=depth(i,ref.size);
      // The estimated depth of a stationary fist drifts as the player
      // changes stance. Re-anchor each arm only from a visible folded
      // guard, never from an extended arm or during a duck.
      const folded=!crossing[j] && observed>=20 && observed<=110 &&
        p[13+i].y-p[11+i].y>=.36*ref.size &&
        p[13+i].y-p[15+i].y>=.10*ref.size &&
        (p[15+i].visibility??0)>=.55;
      if(folded && Math.abs(drop(descent))<=18 && Math.abs(drop(body))<=20){
        start.reach=s.z-wrist.z;
        start.depth=image;
      }
      const travel=s.z-wrist.z-start.reach;
      // At the minimum accepted jab angle (115°), two equal-length arm
      // segments span sin(115°/2) ≈ 84% of their fully extended length.
      const range=Math.max(.18,Math.min(.38,.84*length-start.reach));
      let drive=travel/range;
      if(image!==undefined && start.depth!==undefined && travel>.07)
        drive=Math.max(drive,(image-start.depth)/.65);
      const inferred=extension(start.upper,start.lower,distance(s,wrist));
      const bend=Number.isFinite(observed)?observed:inferred;
      // A depth jump alone is insufficient. Confirm an extended arm as well.
      const degrees=travel>.10 && drive>=.42?Math.max(bend,inferred):bend;
      // Reject only a depth-only strike on a visibly lowered guard arm.
      // Bent elbows and the starting wrist sample are needed for the
      // next stroke, even when a fist briefly drops below the shoulder.
      if(degrees>=115 && drive>=.42 && visible(13+i)){
        const lowElbow=p[13+i].y-p[11+i].y;
        const lowHand=p[15+i].y-p[11+i].y;
        if(lowElbow>.37*ref.size && (lowHand>.16*ref.size || (p[15+i].visibility??0)<.55)
          || lowHand>.26*ref.size && p[15+i].y>p[13+i].y+.06*ref.size)return [0,0];
      }
      return [Math.round(degrees),bounded(100*drive)];
    }
    const [l,a]=arm(arms[0],0),[r,b]=arm(arms[1],1);
    if(!l && !r && (head===undefined || (!visible(15) && !visible(16) && drop(descent)<10)))
      return lost(clipped?edgeHint:'Show both hands');
    const frame:BasicFrame=[ms,l,r,a,b,drop(descent),drop(body)];
    if(!motion)return {hint:'Ready',frame,progress:1};
    function movement(i:number,j:number):[number,number]{
      const points=history[j];
      while(points.length && ms-points[0].ms>320)points.shift();
      if(!visible(13+i) || (!visible(15+i) && !crossing[j]))return [0,0];
      const s=p[11+i],e=p[13+i],hand=p[15+i];
      const now={ms,elbow:e.y-s.y,x:(hand.x-s.x)*w/h,y:hand.y-s.y,imageX:hand.x,imageY:hand.y};
      let rise=0,travel=0,found=false;
      // Compare against a single recent bent-arm observation. Keep no
      // credit for a static raised hand or a wrist flick with a fixed elbow.
      for(const prior of points){
        const delta=prior.elbow-now.elbow;
        if(prior.elbow<.29*ref.size || delta<=0 || now.elbow>.33*ref.size || now.y>.30*ref.size)continue;
        const reach=Math.hypot(prior.x-now.x,prior.y-now.y);
        // A larger lift from an already moving hand must not erase a
        // valid simultaneous lift and reach from an earlier guard frame.
        const valid=jab(frame[1+j],drop(delta),drop(reach));
        if(valid===found?delta>rise:valid){
          rise=delta;travel=reach;found=valid;
        }
      }
      // A projected depth spike or held fist alone must never score or
      // rearm. Require simultaneous elbow lift and wrist travel beyond the edge.
      if(!crossing[j])points.push(now);
      else if(!found){
        frame[1+j]=frame[3+j]=0;
        return [0,0];
      }
      return [drop(rise),drop(travel)];
    }
    const left=movement(arms[0],0),right=movement(arms[1],1);
    const enhanced:BoxFrame=[...frame,...left,...right,drop(head??0)];
    const hint=clipped && actionFor(enhanced)==='Moving'?edgeHint:'Ready';
    return {hint,frame:enhanced,progress:1};
  };
}

// Untimed check using the same evidence and return-to-guard rule as the game.
export function checkBoxingMoves(){
  const counts={Left:0,Right:0,Duck:0};
  let armed=false,feedback='',until=-1,last=-1,lastMove=-Infinity,previous='';
  return (frame:BoxFrame|null,ms:number)=>{
    if(ms-last>600)armed=false;
    if(!frame)return;
    last=ms;
    const action=actionFor(frame);
    if(action==='Guard')armed=true;
    else if(action!=='Moving'){
      if(armed && (action!==previous || ms-lastMove>=220)){
        lastMove=ms;previous=action;
        feedback=action==='Mixed'?'One at a time':action+' · '+(++counts[action]);
        until=ms+900;
      }
      armed=false;
    }
    const hint=!armed?'Return to guard':action==='Guard'?'Try either punch or duck':
      frame[5]>15?'Lower your shoulders and hips together':
      Math.max(frame[3],frame[4])>=15?'Reach toward the lens':'Show both hands';
    return {counts:{...counts},hint,feedback:ms<until?feedback:''};
  };
}
