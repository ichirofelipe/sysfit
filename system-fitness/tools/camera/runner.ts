import {cameraDetector} from '../../src/lib/cameraDetector';
import {boxingReader,checkBoxingMoves} from '../../src/lib/shadowBoxing';
import {cameraOptions,poseReader,samplingInterval} from '../../src/lib/posePipeline';
import {counter,MOVES,type Move} from '../../src/lib/trials';
import {cameraStartMs,poseStart} from '../../src/lib/poseStart';
import {cameraEvidence,fastIntervalMs} from '../../src/lib/cameraSampling';
import {experiments,labCounter,labReader,type Experiment} from '../../src/lib/movementLab';

export const moves=[...Object.keys(MOVES),...Object.keys(experiments),'boxing'];
export function interval(move:string){
  if(!moves.includes(move))throw Error('Unknown movement '+move);
  return Object.hasOwn(experiments,move)?samplingInterval(false,true):fastIntervalMs;
}
export async function run(move:Move|Experiment|'boxing',times:number[],mixed=false,diagnostics=false,lite=false,practiceMode=false){
  const boxing=boxingReader(true,practiceMode,cameraStartMs),check=checkBoxingMoves();
  const actions:{ms:number;action:string}[]=[];
  const push=move==='push',lab=Object.hasOwn(experiments,move);
  const options=cameraOptions(push,!lite && (push||mixed));
  const detector=await cameraDetector({wasmLoaderPath:'/loader.js',wasmBinaryPath:'/binary.wasm'},options,push && !mixed,practiceMode);
  const read=poseReader(push,move as Move),align=poseStart(move as Move,cameraStartMs,push && !mixed);
  const forward=cameraEvidence();
  const count=counter(move as Move),practice=labCounter(move as Experiment,cameraStartMs);
  const inspect=labReader(move as Experiment);
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
  let score=0,ready:number|null=null,last:number|null=null,maxGap=0,valid=0,missing=0,multiple=0,live=0,firstLoss:number|null=null;
  const events:number[]=[],issues=new Map<string,number>(),debug:unknown[]=[];
  let peakSetup=0,calibrations=0,trackingLosses=0,discarded=0;
  const latencies:number[]=[];
  try{
    for(const [i,ms] of times.entries()){
      const img=await createImageBitmap(await (await fetch('/frame/'+i)).blob());
      if(!i){canvas.width=img.width;canvas.height=img.height;}
      ctx.drawImage(img,0,0);img.close();
      const started=performance.now();
      const result=detector.detectForVideo(canvas,ms);
      latencies.push(performance.now()-started);
      const {landmarks:poses,worldLandmarks:world}=result;
      result.close();
      if(!poses.length)missing++;
      if(poses.length>1)multiple++;
      let cue='',tracked=false;
      const old=score;
      if(move==='boxing'){
        const sample=boxing(poses,world,canvas.width,canvas.height,ms);
        const result=check(sample.frame,ms);
        tracked=!!result;
        if(result){
          ready??=ms;
          live++;
          score=Object.values(result.counts).reduce((sum,n)=>sum+n,0);
          if(score>old)actions.push({ms,action:result.feedback.split(' ')[0]});
        }else cue=sample.hint;
        if(diagnostics)debug.push({ms,frame:sample.frame,cue,score,n:poses.length});
      }else if(lab){
        const frame=inspect(poses,canvas.width,canvas.height,ms);
        const state=practice(ms,frame,poses.length>1);
        peakSetup=Math.max(peakSetup,state.progress);
        calibrations=state.calibrations;
        trackingLosses=state.lost;
        discarded=state.discarded;
        if(state.calibrated)ready??=ms;
        tracked=state.tracked;
        score=state.total;
        if(!tracked || !state.calibrated)cue=state.cue;
        if(diagnostics)debug.push({ms,frame,cue:state.cue,score,n:poses.length,progress:state.progress,calibrated:state.calibrated,p:poses[0]});
      }else{
        const {frame,cue:reason}=read(poses,world,canvas.width,canvas.height,ms);
        if(!mixed && !forward(ms,!!frame)){
          if(frame)valid++;
          if(diagnostics)debug.push({ms,frame,cue:reason,n:poses.length,score,p:poses[0],w:world[0],skipped:true});
          continue;
        }
        tracked=!!frame;
        if(ready===null){
          const setup=align(frame,reason,ms);
          if(setup.ready)ready=ms;
          else if(!setup.tracking)cue=setup.hint;
        }else if(frame){
          live++;
          score=count(frame);
        }else cue=reason??'Tracking lost';
        if(diagnostics)debug.push({ms,frame,cue,n:poses.length,score,p:poses[0],w:world[0]});
      }
      if(score>old)events.push(ms);
      if(cue)issues.set(cue,(issues.get(cue)??0)+1);
      if(tracked)valid++;
      if(ready!==null){
        const gap=ms-(last??ready);
        maxGap=Math.max(maxGap,gap);
        if(gap>(move==='boxing'?600:900) && !lab)firstLoss??=ms;
        if(tracked)last=ms;
      }
    }
  }finally{detector.close();}
  const seconds=ready===null?0:(times.at(-1)!-ready)/1000;
  latencies.sort((a,b)=>a-b);
  const latency=(q:number)=>Math.round(latencies[Math.floor(q*latencies.length)]);
  return {ready,score,events,valid,frames:times.length,missing,multiple,maxGap,firstLoss,
    model:options.baseOptions.modelAssetPath,medianMs:latency(.5),p95Ms:latency(.95),
    ...(lab?{peakSetup,calibrations,trackingLosses,discarded}:{}),
    lowRate:!lab && seconds>=1 && live<seconds*4,
    ...(move==='boxing'?{actions}:{}),
    unit:move==='boxing'?'moves':move==='wall'||move==='plank'?'seconds':'reps',
    issues:Object.fromEntries([...issues].sort((a,b)=>b[1]-a[1]).slice(0,3)),
    ...(diagnostics?{debug}:{})};
}
