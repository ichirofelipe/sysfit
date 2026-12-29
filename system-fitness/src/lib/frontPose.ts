import {angle,pushInclination,type Pixel,type World} from './frontPush';
import type {Frame} from './trials';

const sides=[0,1];
const inside=(p:Pixel)=>p && p.x>.005 && p.x<.995 && p.y>.005 && p.y<.995;
const visible=(p:Pixel)=>inside(p) && (p.visibility??0)>=.5;
type Result={frame:Frame;cue?:undefined}|{frame:null;cue:string};
const reject=(cue:string):Result=>({frame:null,cue});

// Shoulder width and depth distinguish a frontal view from a profile.
// In front view, 2D projection hides most of the knee and hip flexion.
export function frontPose(move:'plank'|'squat',p:Pixel[],w:World[]|undefined,width:number,height:number,ms:number,stable?:Pixel):Result|undefined{
  if(!w || ![11,12,23,24,25,26,27,28].every(i=>p[i] && w[i] && Number.isFinite(w[i].x+w[i].y+w[i].z)))return;
  const span=Math.abs(w[11].x-w[12].x);
  if(span<.17 || Math.abs(w[11].z-w[12].z)>span*1.15)return;
  if(![11,12,23,24].every(i=>visible(p[i])))return reject('Center your shoulders and hips in view.');
  const mean=(values:number[])=>Math.round((values[0]+values[1])/2);
  const knees=sides.map(i=>angle(w[23+i],w[25+i],w[27+i]));
  const hips=sides.map(i=>angle(w[11+i],w[23+i],w[25+i]));
  if(!Number.isFinite(knees[0]+knees[1]+hips[0]+hips[1]))return reject('Keep both legs visible.');
  if(move==='squat'){
    if(![25,26,27,28].every(i=>visible(p[i]) || p[i]===stable))return reject('Keep both knees and feet visible.');
    const tilt=pushInclination(p,w,0);
    if(Math.abs(knees[0]-knees[1])>40 || Math.abs(hips[0]-hips[1])>40)
      return reject('Center yourself. Keep both legs in view.');
    return {frame:[ms,mean(knees),0,mean(hips),tilt]};
  }
  if(!sides.every(i=>w[23+i].z-w[11+i].z>.2))return;
  if(Math.abs(p[11].x-p[12].x)*width<.13*Math.min(width,height))
    return reject('Move closer to the camera.');
  if(![13,14,15,16].every(i=>p[i] && (visible(p[i]) || p[i]===stable) && w[i] && Number.isFinite(w[i].x+w[i].y+w[i].z)))
    return reject('Show both forearms, elbows and hands.');
  if(!sides.every(i=>w[13+i].y-w[11+i].y>.08 && w[13+i].z-w[15+i].z>.06))
    return reject('Place both forearms in view with hands toward the camera.');
  if(!sides.every(i=>inside(p[25+i]) && inside(p[27+i]) &&
    (p[25+i].presence??p[25+i].visibility??0)>.8 && (p[27+i].presence??p[27+i].visibility??0)>.8 &&
    w[25+i].z-w[23+i].z>.12 && w[27+i].z-w[25+i].z>.10))
    return reject('Raise the phone or angle it slightly to one side to show your legs.');
  const elbows=sides.map(i=>angle(w[11+i],w[13+i],w[15+i]));
  // Use the nearer shoulder for the elbow measurement. Both forearms must
  // project towards the camera and neither arm may be extended.
  if(!elbows.every(v=>v>=55 && v<=140))return reject('Rest on both forearms. Show bent elbows.');
  const near=w[11].z<w[12].z?0:1;
  // Follow one complete side just as in a side view. A clear bend on
  // the other side always overrides the nearer side.
  const alignment=(angles:number[])=>Math.round(Math.min(...angles)<140?Math.min(...angles):angles[near]);
  return {frame:[ms,alignment(knees),Math.round(elbows[near]),alignment(hips),pushInclination(p,w)]};
}
