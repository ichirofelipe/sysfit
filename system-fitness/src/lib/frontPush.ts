import type {Frame} from './trials';

export type Pixel={x:number;y:number;visibility?:number;presence?:number};
export type World={x:number;y:number;z:number};
type Result={frame:Frame;cue?:undefined}|{frame:null;cue:string};
const inside=(p:Pixel)=>p && p.x>.005 && p.x<.995 && p.y>.005 && p.y<.995;
const vector=(a:World,b:World)=>[a.x-b.x,a.y-b.y,a.z-b.z];
export function angle(a:World,b:World,c:World){
  const u=vector(a,b),v=vector(c,b);
  const cos=u.reduce((sum,n,i)=>sum+n*v[i],0)/(Math.hypot(...u)*Math.hypot(...v));
  return Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI;
}

// The phone can be tilted up from the floor. Estimate camera pitch from the
// two hand-to-ankle lines, only when both agree and the feet recede in depth.
// Do not compensate with a hidden foot or infer a missing joint.
function floorPitch(p:Pixel[],w:World[]){
  const axis=(a:number,b:number)=>{
    const [x,y,z]=vector(w[b],w[a]);
    return Math.atan2(y,Math.hypot(x,z))*180/Math.PI;
  };
  const pitch=[0,1].map(i=>axis(15+i,27+i));
  const supported=[0,1].every(i=>inside(p[15+i]) && inside(p[27+i]) &&
    (p[27+i].visibility??0)>.15 && (p[27+i].presence??p[27+i].visibility??0)>.8 &&
    w[27+i].z-w[15+i].z>.45 && w[27+i].z>w[25+i].z && w[25+i].z>w[23+i].z);
  return supported && Math.abs(pitch[0]-pitch[1])<7 && Math.max(...pitch.map(Math.abs))<18
    ? (pitch[0]+pitch[1])/2 : 0;
}
export function pushInclination(p:Pixel[],w:World[],floor=floorPitch(p,w),sides=[0,1]){
  const trunk=sides.map(i=>{
    const [x,y,z]=vector(w[23+i],w[11+i]);
    return Math.atan2(y,Math.hypot(x,z))*180/Math.PI;
  });
  return Math.round(Math.abs(trunk.reduce((sum,v)=>sum+v,0)/trunk.length-floor));
}

// Image-space angles collapse when feet are directly behind the hands.
// Use the model's metric coordinates only for a front-facing push-up.
// undefined means a different view; null frames must not fall back to 2D.
export function frontPushReader(){
  let armLengths:number[][]=[];
  let knees:number[]=[],hipsSeen:number[]=[];
  let top:{at:number;height:number;left:number;right:number;leftY:number;rightY:number;span:number;floor:number}|undefined;
  let last=-Infinity,stable=-Infinity;
  return (p:Pixel[]|undefined,w:World[]|undefined,width:number,height:number,ms:number):Result|undefined=>{
    // A missing or ambiguous observation never produces a sample. Retain the
    // reference through the same short gap tolerated by the stage validator.
    if(ms-last>900 || ms<=last || (top && ms-top.at>=6000))top=undefined;
    if(!top || ms-last>250){knees=[];hipsSeen=[];}
    if(!p || !(width>0 && height>0) || !Number.isFinite(ms))return;
    const reject=(cue:string):Result=>({frame:null,cue});
    // A single depth glitch must not switch an in-progress front rep to
    // projected side angles. Only accepted frames refresh the 900 ms lock.
    const otherView=()=>top?reject('Keep both hands planted and shoulders centered.'):undefined;
    if(!w)return otherView();
    const joints=[11,12,13,14,15,16,23,24,25,26,27,28];
    if(joints.some(i=>!w[i] || !p[i] || !Number.isFinite(w[i].x+w[i].y+w[i].z)))return otherView();
    const span=Math.abs(p[11].x-p[12].x);
    const mid=(i:number)=>({x:(w[i].x+w[i+1].x)/2,y:(w[i].y+w[i+1].y)/2,z:(w[i].z+w[i+1].z)/2});
    const shoulder=mid(11),hip=mid(23);
    if(hip.z-shoulder.z<.24 || Math.abs(hip.x-shoulder.x)>.30 ||
       Math.abs(w[11].z-w[12].z)>.25 || span*width<.13*Math.min(width,height)){
      return otherView();
    }
    const lift=(p[15].y+p[16].y-p[11].y-p[12].y)/2;
    const anchored=top && Math.abs(span/top.span-1)<.38 &&
      Math.abs(p[15].x-top.left)<top.span*.32 && Math.abs(p[16].x-top.right)<top.span*.32 &&
      Math.abs(p[15].y-top.leftY)<top.height*.22 && Math.abs(p[16].y-top.rightY)<top.height*.22;
    const lowered=anchored && top && lift<top.height*.92;
    const tracked=(i:number)=>inside(p[i]) && ((p[i].visibility??0)>=.50 ||
      (anchored && (p[i].visibility??0)>=(lowered ? .30 : .40) && (p[i].presence??0)>=.90));
    if(![11,12,15,16].every(tracked))
      return reject('Center both shoulders, elbows and hands in view.');
    const sides=[0,1];
    const recedes=(i:number)=>w[25+i].z-w[23+i].z>=.12 && w[27+i].z-w[25+i].z>=.10;
    // From the floor the chest can briefly hide one hip. Use only the
    // other side for alignment, and only while both hands remain anchored.
    const hipsVisible=sides.filter(i=>tracked(23+i));
    if(hipsVisible.length<2){
      const i=hipsVisible[0], other=1-i;
      if(!anchored || !hipsVisible.length || !inside(p[23+other]) || (p[23+other].presence??0)<.9 ||
        (p[23+i].visibility??0)<.5 || !recedes(i) ||
        (p[25+other].visibility??0)>=.55 || (p[27+other].visibility??0)>=.55)
        return reject('Keep your hips centered. Angle the phone slightly to one side.');
    }
    const arms=sides.map(i=>[Math.hypot(...vector(w[11+i],w[13+i])),Math.hypot(...vector(w[13+i],w[15+i]))]);
    const clear=sides.map(i=>tracked(13+i));
    // A tucked elbow can be hidden behind the upper arm. The elbow
    // angle also follows from the measured arm lengths and current
    // shoulder-to-wrist distance, regardless of hand spacing or flare.
    const tucked=lowered && top && lift<=top.height*.76 && hipsVisible.length===2 && clear.some(Boolean) &&
      sides.every(i=>inside(p[13+i]) && (p[13+i].presence??0)>=.9 && tracked(11+i) && tracked(15+i));
    if(!clear.every(Boolean) && !tucked)return reject('Keep both arms in view. Tucked elbows are OK.');
    if(arms.some(([a,b],i)=>clear[i] && (a<.08 || b<.08)))
      return reject('Extend your legs behind you. Keep both hands planted.');
    const elbows=sides.map(i=>{
      if(clear[i])return angle(w[11+i],w[13+i],w[15+i]);
      const [a,b]=armLengths[i];
      const distance=Math.hypot(...vector(w[11+i],w[15+i]));
      return Math.acos((a*a+b*b-distance*distance)/(2*a*b))*180/Math.PI;
    });
    let elbow=Math.round((elbows[0]+elbows[1])/2);
    if(!Number.isFinite(elbow) || Math.abs(elbows[0]-elbows[1])>38)
      return reject('Keep both arms in view and move them together.');
    // At a clear, deep descent a wide grip puts both arms in the image
    // plane. Prefer that directly observed angle if depth is marginal.
    if(lowered && top && lift<top.height*.62 && elbow>105 && elbow<=120 && clear.every(Boolean)){
      const screen=(j:number)=>({x:p[j].x*width,y:p[j].y*height,z:0});
      const projected=sides.map(i=>angle(screen(11+i),screen(13+i),screen(15+i)));
      if(projected.every((v,i)=>v>=55 && v<=110 && Math.abs(v-elbows[i])<25 &&
        Math.abs(p[11+i].x-p[13+i].x)>.23*span))
        elbow=Math.round((projected[0]+projected[1])/2);
    }
    const reach=lift*height/(span*width);
    const extended=elbow>=150;
    // A low wide-angle lens can make straight arms look short relative to
    // shoulder width. Require both elbows to corroborate the shorter reach.
    const clearExtension=Math.min(...elbows)>=150 && sides.every(i=>p[15+i].y>p[13+i].y && p[13+i].y>p[11+i].y);
    if(extended && (reach<(clearExtension ? .55 : .76) || Math.min(...elbows)<135))
      return reject('Start at the top with both arms extended.');
    // At the bottom the torso often hides the feet. Allow lower visibility
    // only after a measured top, with planted hands and a real descent.
    const descending=!extended && lowered;
    if(!top && elbow<=105)return reject('Too low · start at the top with both arms extended.');
    if(elbow<=105 && (!descending || !top || lift>top.height*.76))
      return reject('Lower your chest between your hands, then press back up.');
    // A hidden leg can collapse in depth. Never use it to compute angles,
    // and never discard a clearly observed bent leg to improve the score.
    if(sides.some(i=>!recedes(i) && (!anchored || (p[27+i].visibility??0)>=.55)))
      return reject('Extend your legs behind you. Keep both hands planted.');
    const legs=hipsVisible.filter(i=>{
      const k=p[25+i],a=p[27+i],toe=p[31+i];
      if(!recedes(i)||!inside(k)||!inside(a))return false;
      const foot=Math.max(a.visibility??0,inside(toe)?toe.visibility??0:0);
      const present=(k.presence??k.visibility??0)>=.8 && (a.presence??a.visibility??0)>=.8;
      const returning=anchored && top && lift>=top.height*.76 &&
        angle(w[23+i],w[25+i],w[27+i])>=150 && angle(w[11+i],w[23+i],w[25+i])>=150;
      return ((k.visibility??0)>=.55 && (a.visibility??0)>=.55) ||
        (present && (lowered || returning || ((k.visibility??0)>=.2 && foot>=.1)));
    });
    if(!legs.length)return reject('Raise the phone a little or angle it to one side so your legs are clear.');
    const mean=(measure:(i:number)=>number)=>Math.round(legs.reduce((sum,i)=>sum+measure(i),0)/legs.length);
    let knee=mean(i=>angle(w[23+i],w[25+i],w[27+i]));
    let hips=mean(i=>angle(w[11+i],w[23+i],w[25+i]));
    // At the bottom both knees can disappear behind the chest. A depth
    // collapse can then make the two legs disagree even on their length.
    // Skip the entire observation before it contaminates the rolling filter.
    // Clearly visible bends still reach the scorer immediately.
    if(descending && legs.length===2 && sides.every(i=>
      (p[25+i].visibility??0)<.35 && (p[27+i].visibility??0)<.4)){
      const lengths=sides.map(i=>Math.hypot(...vector(w[23+i],w[27+i])));
      const ratio=Math.min(...lengths)/Math.max(...lengths);
      const difference=Math.abs(angle(w[23],w[25],w[27])-angle(w[24],w[26],w[28]));
      const borderline=difference>3 && legs.every(i=>(p[25+i].visibility??0)<.15 && (p[27+i].visibility??0)<.15) &&
        Math.abs(knee-150)<3;
      if(ratio<.8 || (knee<150 && (difference>17 || (ratio<.9 && difference>10) || borderline)))
        return reject('Keep your legs in view. Angle the phone slightly to one side.');
    }
    // A planted pair of hands anchors the floor reference. Re-estimating it
    // during the descent would rotate the floor as the feet disappear.
    const floor=anchored && top?top.floor:floorPitch(p,w);
    // Use the whole shoulder-to-ankle axis when hips and knees line up.
    // The short shoulder-to-hip axis alone exaggerates camera pitch when
    // the pelvis is behind the chest. Retain both joint angle checks.
    const tilt=knee>=140 && hips>=140 ?
      mean(i=>{
        const [x,y,z]=vector(w[27+i],w[11+i]);
        return Math.abs(Math.atan2(y,Math.hypot(x,z))*180/Math.PI-floor);
      }):pushInclination(p,w,floor,hipsVisible);
    if(!Number.isFinite(knee+hips+tilt))return reject('Keep your body centered in view.');
    // A single noisy knee estimate under the chest can reset the entire
    // rep. Filter only closely spaced, occluded descent samples. A visible
    // or substantially bent knee is always reported immediately.
    if(anchored && knee>=140 && legs.every(i=>(p[25+i].visibility??0)<.5)){
      knees=[...knees.slice(-2),knee];
      if(knees.length===3)knee=[...knees].sort((a,b)=>a-b)[1];
    }else knees=[];
    if(anchored && hips>=140 && legs.every(i=>(p[23+i].visibility??0)<.5)){
      hipsSeen=[...hipsSeen.slice(-2),hips];
      if(hipsSeen.length===3)hips=[...hipsSeen].sort((a,b)=>a-b)[1];
    }else hipsSeen=[];
    // A clearly observed knee bend on either side breaks the rep even
    // when the other leg would pull the mean above the cutoff.
    for(const i of legs)if((p[25+i].visibility??0)>=.6 && (p[27+i].visibility??0)>=.55){
      const observed=angle(w[23+i],w[25+i],w[27+i]);
      if(observed<140)knee=Math.round(Math.min(knee,observed));
    }
    // With a low front lens the ankle landmarks can disappear behind
    // the chest. Treat a short, uncertain alignment reading as a missing
    // sample. The last actual aligned reading starts the grace period.
    const aligned=knee>=150 && hips>=150 && tilt<=30;
    const hidden=legs.every(i=>(p[27+i].visibility??0)<.55);
    // A jump from aligned to folded in a single high-rate observation
    // with both legs occluded is unreliable. A sustained bend still breaks
    // the rep, as does a bend that the camera can actually see.
    if(!aligned && anchored && ms-stable<100 && sides.every(i=>
      (p[25+i].visibility??0)<.4 && (p[27+i].visibility??0)<.2))
      return reject('Keep your legs in view. Angle the phone slightly to one side.');
    if(!aligned && anchored && hidden && ms-stable<=500 && knee>=125 && hips>=140 && tilt<=38 &&
      !(knee<=147 && knees.length===3 && knees.slice(-2).every(v=>v<=147)) &&
      legs.every(i=>(p[25+i].visibility??0)<.8))
      return reject('Keep your legs in view. Angle the phone slightly to one side.');
    if(aligned)stable=ms;
    if(extended && clear.every(Boolean) && hipsVisible.length===2 && aligned){
      // The elbows can still read as extended for the first part of a
      // descent. Avoid continuously recalibrating to a lower reference.
      if(!anchored || !top || lift>=top.height*.92){
        armLengths=arms;
        top={at:ms,height:lift,left:p[15].x,right:p[16].x,leftY:p[15].y,rightY:p[16].y,span,floor};
      }
    }
    last=ms;
    return {frame:[ms,knee,elbow,hips,tilt]};
  };
}
