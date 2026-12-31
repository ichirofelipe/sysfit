import {jointContinuity} from './jointContinuity';

// Local practice only. No mapping to the scored Move or Frame types.
export const experiments={
  jacks:['Jumping jacks','Front view','Start with feet together and arms down. Open both arms and legs, then return.'],
  lunges:['Reverse lunges','Side view','Start with feet together. Step back, bend both knees, then return to your starting spot.'],
  knees:['High knees','Front view','Stand tall with both feet planted. After calibration, alternate knee lifts to hip height.'],
  climbers:['Mountain climbers','Side view','Start in a high plank. Alternate knee drives toward your chest.'],
  jumps:['Squat jumps','Front or side','Start standing. Squat, jump with both feet and land under control. You can land into the next squat.'],
  burpees:['Burpees','Side view','Start standing. Move through a crouch to a straight plank, then return to standing. No jump required.'],
  wall:['Wall sit','Side view','Start standing or settle into a wall sit. Timing begins after calibration. Wall contact cannot be detected.'],
  calves:['Calf raises','Side view','Start with heels down. Keep both toes and heels visible during the lift and return.'],
} as const;
export type Experiment=keyof typeof experiments;
export type Landmark={x:number;y:number;visibility?:number;presence?:number};
type Pair=[number,number];
export type Observation={
  knee:Pair; lift:Pair; upright:boolean; flat:boolean; armsUp:boolean; armsDown:boolean;
  spread:number; scale:number; shoulderWidth:number; facing:number; hipY:number;
  ankleX:Pair; ankleY:Pair; heelY:Pair; toeY:Pair; toeX:Pair; drive:Pair; supported:boolean;
};
const pair=(f:(offset:number)=>number):Pair=>[f(0),f(1)];
const both=(fn:(i:number)=>boolean)=>fn(0) && fn(1);

export function labReader(key:Experiment){
  const continuity=jointContinuity();
  return (poses:Landmark[][],width:number,height:number,ms:number)=>
    observe(key,poses,width,height,continuity(poses,width,height,ms));
}

export function observe(key:Experiment,poses:Landmark[][],width:number,height:number,stable?:Landmark):Observation|null {
  if(poses.length!==1 || !(width>0 && height>0))return null;
  const p=poses[0];
  const hands=key==='jacks'||key==='climbers'||key==='burpees';
  const feet=key==='calves'||key==='jumps';
  const visible=(v:Landmark)=>v && ((v.visibility??0)>=.52 || v===stable) && v.x>.01 && v.x<.99 && v.y>.01 &&
    (v.y<.99 || (key==='jumps' && v.y<.995 && (v.presence??0)>.9 && (v.visibility??0)>.9));
  const wristsRequired=hands && key!=='burpees';
  const required=[11,23,25,27,...(wristsRequired?[15]:[]),...(feet?[29,31]:[])];
  // In profile, the near limb can obscure the far one. Require an entire
  // visible side and an in-frame, high-presence estimate on the far side.
  const profile=experiments[key][1]==='Side view' || key==='jumps';
  const usable=(v:Landmark,near:Landmark)=>{
    if(visible(v))return true;
    if(!profile || !v || !((v.presence??0)>=.95 && v.x>.01 && v.x<.99 && v.y>.01 && v.y<.99))return false;
    const overlap=(key==='wall'||key==='burpees') &&
      Math.hypot((v.x-near.x)*width,(v.y-near.y)*height)<.08*Math.min(width,height);
    return (v.visibility??0)>=(overlap ? .05 : .18);
  };
  const seen=(i:number,side:number)=>visible(p[i+side]) && usable(p[i+1-side],p[i+side]);
  if(![0,1].some(side=>required.every(i=>seen(i,side))))return null;
  const x=(i:number)=>p[i].x*width, y=(i:number)=>p[i].y*height;
  const avg=(i:number)=>(y(i)+y(i+1))/2;
  const mid=(i:number)=>(x(i)+x(i+1))/2;
  const scale=Math.hypot(avg(23)-avg(11),mid(23)-mid(11));
  if(!Number.isFinite(scale)||scale<Math.min(width,height)*.12)return null;
  const knee=pair(i=>{
    const a=Math.atan2(y(23+i)-y(25+i),x(23+i)-x(25+i));
    const b=Math.atan2(y(27+i)-y(25+i),x(27+i)-x(25+i));
    return Math.acos(Math.cos(a-b))*180/Math.PI;
  });
  const nose=visible(p[0])?x(0)-mid(11):0;
  const direction=Math.sign(mid(11)-mid(23));
  return {
    knee,scale,hipY:avg(23),facing:Math.abs(nose)>.08*scale?Math.sign(nose):0,
    shoulderWidth:Math.abs(x(11)-x(12))/scale,
    lift:pair(i=>(y(25+i)-y(23+i))/scale),
    upright:avg(23)-avg(11)>.78*scale,
    flat:Math.abs(avg(23)-avg(11))<.45*scale,
    armsUp:key==='jacks' && both(i=>y(15+i)<y(11+i)-.25*scale),
    armsDown:key==='jacks' && both(i=>y(15+i)>y(11+i)+.45*scale),
    spread:Math.abs(x(27)-x(28))/scale,
    ankleX:pair(i=>x(27+i)),ankleY:pair(i=>y(27+i)),
    heelY:pair(i=>feet?y(29+i):0),toeY:pair(i=>feet?y(31+i):0),toeX:pair(i=>feet?x(31+i):0),
    drive:pair(i=>direction*(x(25+i)-x(23+i))/scale),
    // At least one extended leg, wrists below shoulders and near the floor.
    supported:hands && (seen(15,0)||seen(15,1)) &&
      both(i=>y(15+i)-y(11+i)>.55*scale && Math.abs(x(15+i)-x(11+i))<.8*scale)
      && Math.abs(avg(15)-Math.max(y(27),y(28)))<.55*scale
      && Math.max(...pair(i=>direction*(x(23+i)-x(27+i))))>.95*scale,
  };
}

function viewCue(key:Experiment,o:Observation){
  if(key==='jumps')return '';
  if(experiments[key][1]==='Front view'){
    if(o.shoulderWidth<.43)return 'Face the camera with both shoulders visible.';
  }else if(o.shoulderWidth>(key==='lunges' && o.facing ? .78 : key==='calves' ? .68 : .45))return 'Turn sideways to the camera.';
  return '';
}

function sitPosition(o:Observation,holding=false){
  if(!o.upright || !o.knee.every(n=>n>=75 && n<=112))return false;
  const thighs=o.lift.map(Math.abs);
  // During a hold, tolerate a small disagreement between overlapping thighs
  // only while their average and both knee angles remain within target.
  return Math.max(...thighs)<(holding ? .36 : .32) && thighs[0]+thighs[1]<.64;
}

function startCue(key:Experiment,o:Observation){
  const view=viewCue(key,o);
  if(view)return view;
  const straight=Math.min(...o.knee)>152;
  if(key==='climbers')return o.flat && straight && o.supported?'':'Show a high plank with both hands and feet visible.';
  if(key==='wall' && sitPosition(o))return '';
  if(!o.upright || !straight)return 'Stand upright with both legs straight.';
  if(key==='lunges' && !o.facing)return 'Look straight ahead in profile so the camera can see your nose.';
  if(key==='jacks' && !o.armsDown)return 'Start with both arms down.';
  if(o.spread>(experiments[key][1]==='Side view' ? .48 : .9))return 'Bring your feet together for calibration.';
  if(key==='calves' && !both(i=>o.toeY[i]-o.heelY[i]<.20*o.scale))return 'Start with both heels down.';
  return '';
}

export const detectorVersion=6;
export type LabResult=ReturnType<ReturnType<typeof labCounter>>;
// Live workouts require a full starting hold before the first calibration.
export function labCounter(key:Experiment,initialHoldMs=0){
  let base:Observation|undefined, candidate:Observation|undefined;
  let first:number|undefined, prior:number|undefined, lastGood:number|undefined;
  let stableSince=0,stableFrames=0,stage=0,stageAt=0,side=-1;
  let clean=true,standingSince:number|undefined;
  let footBase:Observation|undefined,shiftedAt:number|undefined;
  let sawPitch=false;
  let stride:{side:number;floor:number;at:number;scale:number}|undefined;
  let pending='',pendingAt=0,waiting=false;
  let lastCount=-Infinity,total=0,hold:number|undefined,valid=0,frames=0,lost=0;
  let discarded=0,calibrations=0,progress=0;
  const events:number[]=[];
  function reset(){
    if(stage || hold!=null)discarded++;
    stage=0;pending='';hold=undefined;standingSince=undefined;
  }
  return (now:number,o:Observation|null,multiple=false)=>{
    let tracked=false;
    const report=(cue:string,current=total)=>({
      total,current,cue,tracked,calibrated:!!base,progress,valid,frames,lost,discarded,calibrations,
      elapsed:Math.max(0,(prior??0)-(first??0)),events:[...events],
    });
    if(!Number.isFinite(now) || (prior!=null && now<=prior))
      return report('Waiting for the next camera frame.',key==='wall'?0:total);
    first??=now;
    frames++;
    const delta=prior==null?0:now-prior;
    const gap=delta>550;
    prior=now;
    if(multiple)o=null;
    if(!o||gap){stride=undefined;pending='';shiftedAt=undefined;}
    // Pause initial calibration on a brief occlusion. After calibration,
    // tracking loss still discards a partial rep or ends the current hold.
    if(!base && candidate && lastGood!=null){
      if(!o && !multiple && now-lastGood<=450){
        clean=false;
        stableSince+=delta;
        return report('Hold your starting position…');
      }
      if(now-lastGood>450)candidate=undefined;
    }
    const view=o?viewCue(key,o):'';
    if(!o || gap || view || (waiting && lastGood!=null && now-lastGood>=1500)){
      stride=undefined;shiftedAt=undefined;
      if(base && !waiting)lost++;
      reset();
      waiting=true;candidate=undefined;stableFrames=0;
      if(lastGood==null || now-lastGood>=1500)base=undefined;
      if(!base)progress=0;
      if(!o || view)return report(view || 'Keep one person and all required joints in view.',key==='wall'?0:total);
    }
    tracked=true;valid++;
    lastGood=now;
    const straight=Math.min(...o.knee)>152;
    const stand=o.upright && straight;
    if(!base){
      // For a moving start, measure the floor under each supporting foot
      // independently. Neither of the two setup lifts scores.
      if(key==='knees' && (calibrations>0 || !initialHoldMs)){
        const high=o.lift.findIndex((lift,i)=>o.upright && lift<.3 && o.lift[1-i]>.55 &&
          o.knee[1-i]>150 && o.ankleY[1-i]-o.ankleY[i]>.5*o.scale);
        if(high<0)pending='';
        else if(pending!=='setup'+high){pending='setup'+high;pendingAt=now;}
        else if(now-pendingAt>=80){
          const floor=o.ankleY[1-high];
          if(stride && stride.side!==high && now-stride.at>=220 && now-stride.at<2200 &&
            Math.abs(stride.floor-floor)<.14*o.scale && Math.abs(stride.scale/o.scale-1)<.12){
            const other=stride.floor;
            base={...o,ankleY:pair(i=>i===high?other:floor)};
            side=high;pending='';stride=undefined;waiting=false;calibrations++;progress=1;
            return report('Calibrated · lift the opposite knee');
          }
          if(!stride || stride.side!==high || now-stride.at>2200)stride={side:high,floor,at:now,scale:o.scale};
        }
        if(stride && now-stride.at>=2200)stride=undefined;
        if(stride){progress=.5;return report('Setup · lift the opposite knee to hip height.');}
      }
      const cue=startCue(key,o);
      const tolerance=key==='wall'||key==='burpees' ? .18 : .13;
      const moved=!candidate || Math.abs(o.scale/candidate.scale-1)>.1 ||
        Math.abs(o.hipY-candidate.hipY)>(key==='wall' && sitPosition(o) ? .12 : .09)*o.scale ||
        !both(i=>Math.abs(o.ankleX[i]-candidate!.ankleX[i])<tolerance*o.scale &&
          Math.abs(o.ankleY[i]-candidate!.ankleY[i])<(key==='wall' ? .20 : key==='jacks' ? .14 : .1)*o.scale) ||
        (key==='lunges' && candidate.facing!==o.facing);
      if(cue || moved){
        candidate=cue?undefined:o;stableSince=now;stableFrames=0;clean=true;
      }
      if(!cue){
        stableFrames++;
        // Heel motion spans only a few pixels. Average the stable reference
        // instead of treating the last noisy foot estimate as floor level.
        if(key==='calves'){
          if(stableFrames===1 || !footBase)footBase={...o};
          else{
            const avg=(a:number,b:number)=>a+(b-a)/stableFrames;
            footBase.hipY=avg(footBase.hipY,o.hipY);
            for(const k of ['heelY','toeY','toeX','ankleY'] as const){
              const prev=footBase[k];
              footBase[k]=pair(i=>avg(prev[i],o[k][i]));
            }
          }
        }
      }
      // Short stances before explosive movements still require a stable
      // sequence of clean samples. Use the longer window after flicker.
      const quick=clean && (key==='climbers'||key==='jumps'||key==='burpees'||key==='jacks');
      const required=Math.max(quick?600:1200,calibrations?0:initialHoldMs);
      progress=Math.min(1,(now-stableSince)/required,stableFrames/(quick?8:6));
      if(cue || progress<1)return report(cue || 'Hold your starting position…',key==='wall'?0:total);
      base=footBase??o;pending='';stride=undefined;waiting=false;side=-1;calibrations++;
      return report('Calibrated · start when ready',key==='wall'?0:total);
    }
    const b=base;
    const feet=pair(i=>Math.abs(b.ankleY[i]-o.ankleY[i])/b.scale);
    // In profile the far ankle can overlap the visible leg during a hold.
    const planted=key==='wall' ? Math.min(...feet)<.12 && Math.max(...feet)<.30 : Math.max(...feet)<.12;
    const home=planted && both(i=>Math.abs(b.ankleX[i]-o.ankleX[i])<.34*b.scale);
    const seated=key==='wall' && sitPosition(o,hold!=null) && (sitPosition(b)?
      home && Math.abs(o.hipY-b.hipY)<.15*b.scale:planted && o.hipY-b.hipY>.33*b.scale);
    if(waiting){
      // A lost transition never completes a rep. Holds can start a fresh interval.
      if(!seated && (startCue(key,o) || !home))
        return report('Tracking restored · return to your starting position.',key==='wall'?0:total);
      waiting=false;
    }
    const advance=(next:number)=>{stage=next;stageAt=now;pending='';};
    function count(delay=450){
      if(now-lastCount>=delay){
        total++;lastCount=now;events.push(now-first!);
      }else discarded++;
      advance(0);
    }
    // Require consecutive samples. Never infer the missing half of a movement.
    function confirmed(state:string,match:boolean){
      if(!match){pending='';return false;}
      if(pending!==state){pending=state;pendingAt=now;return false;}
      return now-pendingAt>=55;
    }
    if(stage && now-stageAt>(key==='burpees'?12000:6000)){
      reset();waiting=true;
      return report('Transition expired · return to the start.');
    }
    switch(key){
      case 'jacks':{
        if(!stage){
          const wide=o.spread>Math.max(.95,b.spread+.55);
          if(confirmed('open',o.upright && o.armsUp && wide))advance(1);
          else return report(o.armsUp && !wide?'Feet need to open with the arms.':
            wide && !o.armsUp?'Show both wrists above the shoulders.':'Open arms and feet together.');
        }else{
          // On landing the ankle estimate can dip slightly below the
          // calibrated floor. Keep the original clearance for raised feet.
          const landed=planted || (Math.min(...feet)<.12 && both(i=>{
            const delta=(o.ankleY[i]-b.ankleY[i])/b.scale;
            return delta>-.12 && delta<.16;
          }));
          if(confirmed('closed',o.armsDown && o.spread<.85 && stand && landed))count();
        }
        return report(stage?'Return with arms down and feet together.':'Open arms and feet together.');
      }
      case 'lunges':{
        const steps=pair(i=>b.facing*(b.ankleX[i]-o.ankleX[i])/b.scale);
        const back=Math.max(...steps)>.75 && Math.abs(Math.min(...steps))<.35;
        if(!stage){
          // A diagonal camera foreshortens the rear leg on alternating steps.
          const split=o.spread>(b.shoulderWidth>.45 ? .75 : .9);
          if(confirmed('rear',back && o.upright && split && Math.max(...o.knee)<138))advance(1);
          else return report(Math.min(...steps)<-.4?'Forward step detected · step back from the starting spot.':
            back?'Waiting for both knees to bend.':'Keep one foot in place and step backward.');
        }else if(confirmed('return',stand && home && o.spread<.5))count(650);
        return report(stage?'Return to your starting spot.':'Ready for the next backward step.');
      }
      case 'knees':
      case 'climbers':{
        const high=key==='knees';
        const position=high?o.upright:o.flat && o.supported;
        // A knee moving toward a front camera can appear straight in projection.
        // Check vertical displacement and the supporting foot instead of its angle.
        const hit=o.knee.findIndex((angle,i)=>o.knee[1-i]>140 && (high
          ? (o.lift[i]<.2 || (o.lift[i]<.3 && o.ankleY[1-i]-o.ankleY[i]>.5*b.scale)) &&
            o.lift[1-i]>.5 && b.ankleY[i]-o.ankleY[i]>.25*b.scale &&
            Math.abs(o.ankleY[1-i]-b.ankleY[1-i])<.18*b.scale
          : o.drive[i]>.12 && (angle<115 || (angle<130 && (o.drive[i]>.45 || pending==='drive'+i)))));
        if(confirmed('drive'+hit,position && hit>=0 && side!==hit) && now-lastCount>=220){
          side=hit;count(220);
        }
        return report(!position?(high?'Return to an upright position.':'Show a high plank with both hands visible.'):
          side===hit && side>=0?'Waiting for the opposite knee.':
          high?'Show one knee near hip height.':'Drive one knee toward your chest.');
      }
      case 'jumps':{
        // A knee can look straight head-on. Require a substantial hip
        // drop and both thighs close to horizontal for that view.
        const depth=o.hipY-b.hipY;
        const crouch=planted && ((Math.max(...o.knee)<120 && depth>.2*b.scale) ||
          (b.shoulderWidth>.43 && depth>.38*b.scale && o.lift.every(n=>Math.abs(n)<.45)));
        const airborne=stand && both(i=>b.toeY[i]-o.toeY[i]>.075*b.scale && b.ankleY[i]-o.ankleY[i]>.12*b.scale)
          && b.hipY-o.hipY>.1*b.scale;
        if(!stage && confirmed('bend',crouch))advance(1);
        else if(stage===1){
          if(stand && home && !airborne)standingSince??=now;
          else standingSince=undefined;
          if(confirmed('flight',airborne))advance(2);
          else if(standingSince!=null && now-standingSince>=200){
            reset();return report('No flight detected · keep both feet visible.');
          }
        }else if(stage===2 && confirmed('land',home && (stand || crouch) &&
          both(i=>Math.abs(b.toeY[i]-o.toeY[i])<.12*b.scale))){
          count(700);
          if(crouch)advance(1);
        }
        return report(['Waiting for a squat.','Waiting for both feet to clear the floor.','Land with both feet in view.'][stage]);
      }
      case 'burpees':{
        const low=Math.min(...o.knee)<135 && o.hipY-b.hipY>.2*b.scale;
        if(!stage && confirmed('crouch',low))advance(1);
        else if(stage===1){
          if(confirmed('plank',o.flat && straight && o.supported && o.hipY-b.hipY>.45*b.scale))advance(2);
          else if(stand && home)reset();
        }else if(stage===2 && confirmed('tuck',low))advance(3);
        else if(stage===3 && confirmed('stand',stand && planted &&
          both(i=>Math.abs(b.ankleX[i]-o.ankleX[i])<.65*b.scale)))count(1000);
        return report(['Waiting for a crouch.','Show a straight plank with hands and feet visible.',
          'Bring your feet back toward your hands.','Return to standing.'][stage]);
      }
      case 'wall':{
        if(!seated){
          if(hold!=null)reset();
          return report('Waiting for a seated position with thighs near horizontal.',0);
        }
        hold??=now;
        const seconds=Math.floor((now-hold)/1000);
        if(seconds>total){total=seconds;events.push(now-first);}
        return report('Timing uninterrupted hold.',seconds);
      }
      case 'calves':{
        const moved=both(i=>Math.abs(b.toeX[i]-o.toeX[i])>.18*b.scale);
        if(moved){
          shiftedAt??=now;
          if(now-shiftedAt>500){
            reset();base=undefined;candidate=undefined;progress=0;shiftedAt=undefined;
            return report('Feet moved · stand with heels down to recalibrate.');
          }
        }else shiftedAt=undefined;
        const still=both(i=>Math.abs(b.toeY[i]-o.toeY[i])<.11*b.scale && Math.abs(b.toeX[i]-o.toeX[i])<.12*b.scale);
        if(!stand || !still){
          reset();
          return report('Keep both toes stationary and legs visible.');
        }
        const rise=pair(i=>(b.heelY[i]-o.heelY[i]+o.toeY[i]-b.toeY[i])/b.scale);
        const hip=(b.hipY-o.hipY)/b.scale;
        const heel=pair(i=>(b.heelY[i]-o.heelY[i])/b.scale);
        const ankles=pair(i=>(b.ankleY[i]-o.ankleY[i])/b.scale);
        // In an oblique view the estimated toes can follow the heels a
        // little. Require synchronized vertical travel and a change in pitch.
        const lifted=hip>.085 && Math.min(...ankles)>.035 && Math.min(...heel)>.025 &&
          Math.min(...rise)>-.02 && rise[0]+rise[1]>.02;
        const clear=both(i=>rise[i]>.085 && heel[i]>.065);
        const down=Math.abs(hip)<.05 && both(i=>Math.abs(ankles[i])<.045 &&
          Math.abs(heel[i])<.055 && Math.abs(rise[i])<.055);
        if(pending!=='rise')sawPitch=false;
        if(clear || (lifted && Math.min(...rise)>0 && rise[0]+rise[1]>.05))sawPitch=true;
        if(!stage && confirmed('rise',lifted || clear) && sawPitch)advance(1);
        else if(stage && confirmed('down',down))count();
        return report(stage?'Waiting for both heels to return.':'Waiting for both heels to lift.');
      }
    }
  };
}
