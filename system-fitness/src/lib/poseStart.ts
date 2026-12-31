import {calibrationCue, onePersonCue, type Frame, type Move} from './trials';

// One dropped observation at four samples per second, plus timing jitter.
export const setupGraceMs=550;
export const cameraStartMs=3000;

// Hysteresis is confined to setup. A borderline reading can preserve progress,
// but can neither advance the clock nor start an attempt.
function nearStart(move:Move, [,knee,elbow,hip,tilt]:Frame){
  if(move==='squat')return tilt>=52 && knee>=145 && hip>=140;
  return tilt<=37 && knee>=140 && hip>=140 &&
    (move==='push'?elbow>=138:elbow>=50 && elbow<=130);
}

export function poseStart(move:Move|'body',duration=cameraStartMs,allowPushRecovery=false){
  const recover=allowPushRecovery && move==='push';
  const grace=recover?900:setupGraceMs;
  const windowSize=recover?16:8;
  let lastGood=-Infinity, lastTick=-Infinity, elapsed=0;
  let recent:boolean[]=[];
  return (frame:Frame|null,cue?:string,now=frame?.[0]??Math.round(performance.now()))=>{
    const issue=cue || (!frame?'Show one full body in the camera.':move==='body'?'':calibrationCue(move,frame));
    const lost=now-lastGood>grace || now<lastTick || cue===onePersonCue ||
      (frame && move!=='body' && !nearStart(move,frame));
    if(lost){elapsed=0;lastGood=-Infinity;recent=[];}
    const valid=!!frame && !issue;
    if(valid || Number.isFinite(lastGood)){
      recent.push(valid);
      if(recent.length>windowSize)recent.shift();
      // Isolated flashes of green in mostly unusable video are not a hold.
      if(recent.length===windowSize && recent.filter(Boolean).length<windowSize/2){
        recent=[];elapsed=0;lastGood=-Infinity;
      }
    }
    if(valid){
      // Cap time credit per observation. Repeated or missing frames earn none.
      if(Number.isFinite(lastGood) && now-lastGood<=setupGraceMs)elapsed+=Math.min(250,now-lastTick);
      lastGood=now;
    }
    lastTick=now;
    const tracking=Number.isFinite(lastGood);
    const ready=valid && elapsed>=duration;
    const seconds=Math.max(1,Math.ceil((duration-elapsed)/1000));
    const hint=tracking?'Hold position · Starting in '+seconds:issue;
    return {tracking,ready,hint,elapsed,countdown:tracking?seconds:0,progress:Math.min(100,Math.floor(100*elapsed/duration))};
  };
}
