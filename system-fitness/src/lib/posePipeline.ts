import {frontPushReader,pushInclination,type Pixel,type World} from './frontPush';
import {setupGraceMs} from './poseStart';
import {readPose, wristHeight} from './trials';
import {frontPose} from './frontPose';
import {jointContinuity} from './jointContinuity';
import type {Move} from './trials';

// Shared by live capture and the offline camera regression suite. There is
// deliberately no file source or alternate scoring path in the player app.
export const presenceThreshold=(push:boolean)=>push ? .95 : .5;
export const samplingInterval=(push:boolean,lab:boolean)=>lab?65:push?100:110;
export const cameraOptions=(push:boolean,full:boolean)=>({
  baseOptions:{modelAssetPath:full?'/pose_landmarker_full.task':'/pose_landmarker_lite.task'},
  runningMode:'VIDEO' as const,numPoses:2,minPoseDetectionConfidence:.6,minTrackingConfidence:.6,
  minPosePresenceConfidence:presenceThreshold(push),
});

// The phone is mirrored. Avoid ambiguous left/right instructions.
export function edgeCue(p:Pixel[],hands:boolean,feet:boolean,width?:number,height?:number){
  const outside=(i:number)=>p[i] && (p[i].x<.01 || p[i].x>.99);
  const low=(i:number)=>p[i]?.y>=.99;
  const high=(i:number)=>p[i]?.y<=.01;
  const joints=[11,12,23,24,...(hands?[13,14,15,16]:[]),...(feet?[27,28]:[])];
  if((joints.some(i=>p[i]?.x<=.01) && joints.some(i=>p[i]?.x>=.99)) ||
    (joints.some(low) && joints.some(high)))return 'Too close · move the phone back until you fit.';
  if(hands && [15,16].every(low) && [11,12].every(i=>p[i]?.y<.42))
    return 'Too close · move the phone back so your hands fit below your shoulders.';
  if(hands && [13,14,15,16].some(outside))return 'Arms cut off · turn the phone sideways or move it back slightly.';
  if(hands && [15,16].some(low))return 'Tilt down a little to show both hands.';
  if(hands && [15,16].some(high))return 'Leave room above your hands. Tilt up slightly.';
  if([11,12].some(high))return 'Tilt up slightly to show your shoulders.';
  if(feet && [27,28].some(low))return 'Tilt down a little to show your ankles.';
  if([11,12,23,24].some(outside) || (feet && [27,28].some(outside)))
    return 'Center yourself. Turn the phone sideways for more width.';
  if(width && height && [11,12,23,24].every(i=>(p[i]?.visibility??0)>.55)){
    const body=Math.max(...[0,1].map(i=>Math.hypot((p[11+i].x-p[23+i].x)*width,(p[11+i].y-p[23+i].y)*height)));
    const span=Math.abs(p[11].x-p[12].x)*width;
    if(body<.12*Math.min(width,height) && span<.13*Math.min(width,height))return 'Move closer to the camera.';
  }
}

export function poseReader(push:boolean,move?:Move){
  const front=frontPushReader();
  const continuity=jointContinuity();
  let hold:number[][]=[],lastAligned=-Infinity;
  let side:number|undefined,seen=-Infinity;
  return (poses:Pixel[][],world:World[][]|undefined,width:number,height:number,ms:number)=>{
    if(ms-seen>setupGraceMs || poses.length>1)side=undefined;
    const stable=move==='plank'||move==='squat'?continuity(poses,width,height,ms):undefined;
    const frontal=poses.length===1 && (move==='plank'||move==='squat')?
      frontPose(move,poses[0],world?.[0],width,height,ms,stable):
      front(push && poses.length===1?poses[0]:undefined,world?.[0],width,height,ms);
    const reading=frontal??readPose(poses,width,height,ms,side,move==='squat',stable);
    // Use a short, time-based filter so faster phones don't respond
    // differently to the same noisy hold. Don't fill a gap with old angles.
    if(move==='plank' && frontal?.frame){
      const f=frontal.frame;
      if(f[1]>=135 && f[2]>=55 && f[2]<=130 && f[3]>=150 && f[4]<=30){
        const hidden=[25,26,27,28].every(i=>(poses[0][i].visibility??0)<.4);
        hold=[...hold.filter(v=>ms>v[0] && ms-v[0]<=200),[...f]];
        if(hold.length>=3){
          const median=(j:number)=>hold.map(v=>v[j]).sort((a,b)=>a-b)[Math.floor(hold.length/2)];
          if(hidden)f[1]=median(1);
          f[2]=median(2);
        }
        if(f[1]>=150 && f[2]>=60 && f[2]<=120)lastAligned=ms;
        else if(ms>lastAligned && ms-lastAligned<=setupGraceMs &&
          (hidden || f[1]>=150) && f[2]>=58 && f[2]<=124)
          return {frame:null,cue:'Keep a straight plank. Show both forearms.',wrist:undefined};
      }else{hold=[];lastAligned=-Infinity;}
    }else{hold=[];lastAligned=-Infinity;}
    // Oblique floor views shorten the torso in the 2D projection. Use
    // actual depth for tilt, retaining all the side-view joint checks.
    const w=world?.[0],p=poses[0];
    if(push && !frontal && reading.frame && w && [11,12,15,16,23,24,25,26,27,28].every(i=>
      w[i] && Number.isFinite(w[i].x+w[i].y+w[i].z) && (p[i]?.visibility??0)>.35) &&
      [0,1].every(i=>w[23+i].z-w[11+i].z>.15 && w[27+i].z-w[23+i].z>.25 &&
        Math.abs(w[23+i].x-w[11+i].x)>.2) && reading.frame[4]<55){
      reading.frame[4]=pushInclination(p,w);
    }
    if(reading.frame && 'side' in reading && typeof reading.side==='number'){side=reading.side;seen=ms;}
    const edge=!reading.frame && poses.length===1?edgeCue(poses[0],move!=='squat',!push,width,height):undefined;
    const cue=edge??(push && !poses.length?'Return to view. Keep both hands in frame.':reading.cue);
    return {frame:reading.frame,cue,wrist:reading.frame&&!frontal?wristHeight(poses[0]):undefined};
  };
}
