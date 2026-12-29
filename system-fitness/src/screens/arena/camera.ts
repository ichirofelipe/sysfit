import type { Landmark } from '../../lib/movementLab';
import {cameraOptions,poseReader,presenceThreshold,samplingInterval} from '../../lib/posePipeline';
import {cameraDetector} from '../../lib/cameraDetector';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type {Frame,Move} from '../../lib/trials';
import type {World} from '../../lib/frontPush';
import {cameraMeter,cameraEvidence,fastIntervalMs,type CameraRate} from '../../lib/cameraSampling';
import {poseWorker} from './poseWorker';
import {prepareOrientation} from './cameraOrientation';
import {boxerIndex} from '../../lib/shadowBoxing';

// Prefer the lens's widest available framing. Some WebViews expose no
// zoom controls, or advertise controls which reject applyConstraints.
async function wideView(track:MediaStreamTrack){
  try{
    const range=(track.getCapabilities?.() as {zoom?:{min:number}}|undefined)?.zoom;
    if(range && Number.isFinite(range.min) && range.min>0)
      await track.applyConstraints({advanced:[{zoom:range.min} as MediaTrackConstraintSet]});
  }catch{ /* The normal front camera still works. */ }
}

export async function capture(video:HTMLVideoElement, signal:AbortSignal,
  receive:(frame:Frame|null,height?:number,hint?:string,ms?:number)=>boolean|void, fail:()=>void, overlay?:HTMLCanvasElement|null,
  inspect?:(poses:Landmark[][],width:number,height:number,ms:number,world?:World[][])=>boolean,
  pushStage?:()=>boolean,stage?:()=>Move|undefined,
  {onRate,privatePractice=false,boxing=false,preferGpu=true,fast=false}:{
    onRate?:(rate:CameraRate)=>void;privatePractice?:boolean;boxing?:boolean;preferGpu?:boolean;fast?:boolean;
  }={}) {
  const firstMove=stage?.();
  if(firstMove)await prepareOrientation(firstMove,signal);
  if(signal.aborted)return;
  const portrait=window.innerHeight>window.innerWidth;
  const videoOptions={facingMode:'user',width:{ideal:portrait?480:640},height:{ideal:portrait?640:480},
    resizeMode:{ideal:'none'},frameRate:{ideal:30}};
  const stream=await navigator.mediaDevices.getUserMedia({
    audio:false,video:videoOptions,
  });
  let model:Awaited<ReturnType<typeof cameraDetector>>|undefined;
  let raf=0,previewId:number|undefined,presented:number|undefined;
  const stop=()=>{
    cancelAnimationFrame(raf);
    if(previewId!=null)video.cancelVideoFrameCallback(previewId);
    stream.getTracks().forEach(t=>t.stop());
    model?.close();
    model=undefined;
    if(video.srcObject===stream) video.srcObject=null;
  };
  if(signal.aborted) return stop();
  signal.addEventListener('abort',stop,{once:true});
  try {
    await wideView(stream.getVideoTracks()[0]);
    if(signal.aborted)return;
    video.srcObject=stream;
    await video.play();
    if(signal.aborted) return;
    let push=!!pushStage?.();
    const evidence=cameraEvidence(),meter=cameraMeter();
    // Acceleration is independent of each event's scoring cadence. Only
    // individual push-up checks use the additional single-body tracker.
    const follow=fast && push;
    const worker=(gpu:boolean)=>poseWorker(signal,wasmLoaderPath,wasmBinaryPath,push,!!pushStage,privatePractice,gpu,follow);
    let useGpu=preferGpu;
    let detect=await worker(useGpu);
    const create=()=>cameraDetector({wasmBinaryPath,wasmLoaderPath},cameraOptions(push,!!pushStage),follow,privatePractice);
    if(signal.aborted)return;
    if(!detect)model=await create();
    if(signal.aborted) return stop();
    if(video.requestVideoFrameCallback){
      const note:VideoFrameRequestCallback=(_,metadata)=>{
        if(signal.aborted)return;
        presented=metadata.presentedFrames;
        previewId=video.requestVideoFrameCallback(note);
      };
      previewId=video.requestVideoFrameCallback(note);
    }
    let move=stage?.(),read=poseReader(push,move);
    let last=0,time=-1,lastAligned=-Infinity,guideValid=false;
    function draw(poses:Landmark[][],valid:boolean,now:number){
      if(!overlay)return;
      if(valid)lastAligned=now;
      else if(poses.length>1)lastAligned=-Infinity;
      // An uncertain sample is neutral for a moment. It is never counted.
      drawGuide(overlay,poses,valid,video.videoWidth,video.videoHeight,!!inspect,now-lastAligned<300);
    }
    let latency=0;
    function report(now:number,valid:boolean,sent:boolean,gpu:boolean){
      if(!onRate)return;
      const elapsed=Math.max(0,performance.now()-now);
      latency=latency ? .85*latency+.15*elapsed : elapsed;
      const rate=meter(now,presented,valid,sent,!!detect);
      if(rate)onRate({...rate,device:gpu?'GPU':'CPU',latencyMs:Math.round(latency)});
    }
    function deliver(poses:Landmark[][],world:World[][]|undefined,now:number,gpu=false){
      if(inspect){
        if(boxing && poses.length>1){
          const index=boxerIndex(poses,video.videoWidth,video.videoHeight,privatePractice);
          if(index>=0){
            poses=[poses[index]];
            world=world?.[index]?[world[index]]:undefined;
          }
        }
        const valid=inspect(poses,video.videoWidth,video.videoHeight,now,world);
        report(now,valid,valid,gpu);
        draw(poses,valid,now);
        return;
      }
      const {frame,wrist,cue}=read(poses,world,video.videoWidth,video.videoHeight,now);
      const send=!fast || evidence(now,!!frame);
      report(now,!!frame,send,gpu);
      if(send)guideValid=receive(frame,wrist,cue,now)??!!frame;
      if(!signal.aborted)draw(poses,guideValid && (!!frame || send),now);
    }
    let lastVideo=performance.now(),lastPresented:number|undefined;
    async function background(now:number){
      try{
        const result=await detect!(video,now,push);
        if(signal.aborted)return;
        // Drop an in-flight observation if the exercise changed while it
        // was being processed. Never credit it to the new stage.
        if(result && (move!==stage?.() || push!==!!pushStage?.())){tick();return;}
        if(!result){
          detect=useGpu?await worker(false):undefined;
          useGpu=false;
          if(signal.aborted)return;
          if(!detect)model=await create();
          if(signal.aborted)return stop();
          lastVideo=performance.now();
        }else if(performance.now()-now<=550){
          deliver(result.landmarks,result.worldLandmarks,now,result.gpu);
        }else{
          if(inspect)deliver([],undefined,now);
          else receive(null,undefined,'Detection is slow. Close other apps and retry.',now);
        }
        if(!signal.aborted)tick();
      }catch{if(!signal.aborted)fail();}
    }
    function tick() {
      if ((!model && !detect) || signal.aborted) return;
      // In a mixed trial, reconfigure during rest before the next stage.
      // Suspend inference until MediaPipe finishes changing its graph.
      const nextPush=!!pushStage?.();
      const nextMove=stage?.();
      const changed=push!==nextPush;
      if(nextMove!==move || changed){
        move=nextMove;
        push=nextPush;
        read=poseReader(push,move);
        lastAligned=-Infinity;
      }
      if(model && changed){
        void model.setOptions({minPosePresenceConfidence:presenceThreshold(push)}).then(()=>{
          if(!signal.aborted)raf=requestAnimationFrame(tick);
        }).catch(()=>{if(!signal.aborted)fail();});
        return;
      }
      const interval=fast?(detect || boxing?fastIntervalMs:80):samplingInterval(push,!!inspect);
      const now=Math.round(performance.now());
      const fresh=presented===undefined?video.currentTime!==time:presented!==lastPresented;
      if (now-last>=interval && fresh && video.readyState>=2) {
        last=lastVideo=now;time=video.currentTime;lastPresented=presented;
        if(detect){void background(now);return;}
        if(!model)return;
        try {
          const result=model.detectForVideo(video,now);
          // A receiver may synchronously stop capture and dispose the model.
          // Release the result first. We only request JS landmarks, no masks.
          const poses=result.landmarks;
          const world=result.worldLandmarks;
          result.close();
          deliver(poses,world,now);
        } catch { fail(); return; }
      } else if(now-lastVideo>5000){fail();return;}
      if(!signal.aborted)raf=requestAnimationFrame(tick);
    }
    stream.getVideoTracks()[0].addEventListener('ended',fail,{signal});
    tick();
  } catch (e) {stop();throw e;}
}

function drawGuide(canvas:HTMLCanvasElement,poses:{x:number;y:number;visibility?:number}[][],valid:boolean,w:number,h:number,feet=false,uncertain=false){
  if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.clearRect(0,0,w,h);
  const body=poses.length===1?poses[0]:[];
  ctx.strokeStyle=valid?'#41fbd8':uncertain?'#82ccff':'#ffba66';
  ctx.fillStyle='white';
  ctx.lineWidth=Math.max(w/220,2);
  const limbs=[[15,13,11,23,25,27],[16,14,12,24,26,28],[11,12],[23,24]];
  if(feet)limbs.push([27,29,31,27],[28,30,32,28]);
  for(const limb of limbs){
    ctx.beginPath();
    let connected=false;
    for(const i of limb){
      const p=body[i];
      if(!p || (p.visibility??0)<.55){connected=false;continue;}
      const x=w*p.x,y=h*p.y;
      if(connected)ctx.lineTo(x,y);
      else ctx.moveTo(x,y);
      ctx.fillRect(x-3,y-3,6,6);
      connected=true;
    }
    ctx.stroke();
  }
}
