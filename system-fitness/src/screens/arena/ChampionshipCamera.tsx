import { useEffect, useRef, useState } from 'react';
import { calibrationCue, counter, type Frame } from '../../lib/trials';
import { poseStart } from '../../lib/poseStart';
import { PoseSetup } from './PoseSetup';
import type {CameraRate} from '../../lib/cameraSampling';
import { championship, title, type Competition, type Stage } from '../../services/championship';
import { multiplayer } from '../../services/multiplayer';

type Props={
  owner:string;stage:Stage;
  duelId?:string;
  setupDeadline?:number;
  tone?:(hz:number)=>void;
  done:(result?:Competition,message?:string)=>void;
};

export function ChampionshipCamera({owner,stage,done,tone,duelId,setupDeadline}:Props){
  const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const cancel=useRef<()=>void>(()=>{});
  const {kind,move,goal}=stage;
  const hold=kind==='endurance';
  const seconds=kind==='survival'?45:60;
  const [hint,setHint]=useState('Opening camera…');
  const [progress,setProgress]=useState(0);
  const [countdown,setCountdown]=useState(0);
  const [lost,setLost]=useState(false);
  const [rate,setRate]=useState<CameraRate>();
  const [score,setScore]=useState(0),[left,setLeft]=useState(seconds);
  const [status,setStatus]=useState<'align'|'starting'|'live'|'saving'>('align');
  const [setupLeft,setSetupLeft]=useState<number>();
  useEffect(()=>{
    if(setupDeadline==null||status!=='align')return;
    const timer=setInterval(()=>{
      const left=Math.ceil((setupDeadline-performance.now())/1000);
      if(left<=0){
        clearInterval(timer);
        done(undefined,'Camera setup time expired.');
      }else setSetupLeft(left);
    },200);
    return ()=>clearInterval(timer);
  },[setupDeadline,status,done]);
  // The camera owns one fixed event and RPC sequence until unmount.
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    const count=counter(move,cue=>setHint(cue));
    const align=poseStart(move);
    let disposed=false,ending=false,starting=false,nonce='',origin=-1,last=-1;
    let previous=0;
    let frames:Frame[]=[],offset=0,checked=false;
    let pending=Promise.resolve();
    const fail=(e:unknown)=>{
      if(disposed)return;
      disposed=true;controller.abort();
      done(undefined,e instanceof Error?e.message:'Could not save this attempt. Refresh your scores.');
    };
    // Keep sampling during checkpoints and segment uploads. Only the server
    // issues a nonce for the next segment, so requests must remain ordered.
    const queue=(action:()=>Promise<void>)=>{
      pending=pending.then(()=>disposed?undefined:action()).catch(fail);
    };
    const begin=async()=>{
      const result=duelId?await multiplayer<{nonce:string}>(owner,'begin',{id:duelId}):
        await championship<{nonce:string}>(owner,stage.nonce?'continue':'begin',
        {event:kind,season:stage.season,nonce:stage.nonce});
      if(disposed)return;
      nonce=result.nonce;last=performance.now();setStatus('live');
    };
    const finish=(submit:boolean,message?:string)=>{
      if(disposed||ending)return;
      ending=true;controller.abort();setStatus('saving');
      if(!starting){done(undefined,message);return;}
      const evidence=frames;
      queue(async()=>{
        if(duelId){
          const complete=submit && checked && evidence.length>1;
          await multiplayer(owner,complete?'submit':'stop',{id:duelId,nonce,frames:complete?evidence:undefined});
          if(!disposed)done(undefined,complete?'Score submitted.':message);
          return;
        }
        const result=submit && checked && evidence.length>1
          ?await championship(owner,'submit',{nonce,frames:evidence})
          :await championship(owner,'stop',{nonce});
        if(!disposed)done(result,message);
      });
    };
    cancel.current=()=>finish(hold,starting?(hold?'Hold ended.':'Attempt stopped.'):undefined);
    const interrupt=()=>finish(hold,'Tracking interrupted. Only verified results count.');
    const watchdog=setInterval(()=>{if(nonce && performance.now()-last>900)interrupt();},150);
    signal.addEventListener('abort',()=>clearInterval(watchdog),{once:true});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt();},{signal});
    void import('./camera').then(({capture})=>{
      if(disposed||ending)return;
      return capture(video.current!,signal,(frame,_,cue,capturedAt)=>{
        if(ending||disposed)return;
        if(!nonce){
          if(starting)return;
          const setup=align(frame,cue,capturedAt);
          setProgress(setup.progress);
          setCountdown(setup.countdown);
          if(setup.ready){
            starting=true;setStatus('starting');setHint('Get ready…');
            queue(begin);
          }else setHint(setup.hint);
          return setup.tracking;
        }
        if(!frame && !hold && (capturedAt??performance.now())-last<300)return;
        setLost(!frame);
        if(!frame){if(hold)interrupt();else setHint(cue||'Return to view');return;}
        if(frame[0]-last>900){interrupt();return;}
        last=frame[0];
        if(origin<0){origin=last;tone?.(960);}
        const elapsed=last-origin;
        if(!hold && elapsed>seconds*1000){finish(true);return;}
        if(hold && calibrationCue('plank',frame)){finish(true,'Hold ended.');return;}
        const sample:Frame=[elapsed-offset,frame[1],frame[2],frame[3],frame[4]];
        frames.push(sample);
        const value=hold?Math.floor(elapsed/1000):count(sample);
        if(value>previous && (move!=='plank' || value%5===0 || value===goal))tone?.(700);
        previous=value;
        if(hold)setHint('Continuous hold · Release to finish');
        setScore(value);setLeft(seconds-Math.floor(elapsed/1000));
        if(!checked && elapsed>=(hold||goal?1000:30000)){
          checked=true;
          const prefix=frames.slice();
          queue(async()=>{
            if(duelId)await multiplayer(owner,'checkpoint',{id:duelId,nonce,frames:prefix});
            else await championship(owner,'checkpoint',{nonce,frames:prefix});
          });
        }
        if(hold && sample[0]>=30000){
          const chunk=frames;
          offset=elapsed;
          frames=[[0,frame[1],frame[2],frame[3],frame[4]]];
          queue(async()=>{
            const next=await championship<{nonce:string}>(owner,'submit',{nonce,frames:chunk,more:true});
            nonce=next.nonce;
          });
        }
        if(!hold && (elapsed>=seconds*1000 || (goal && value>=goal)))finish(true);
      },()=>finish(hold,'Camera unavailable. Check permissions and lighting.'),canvas.current,undefined,move==='push'?()=>true:undefined,()=>move,{onRate:setRate});
    }).catch(fail);
    return ()=>{disposed=true;controller.abort();};
  },[owner,kind,move,goal,seconds,stage,hold,done,tone,duelId]);
  return <PoseSetup video={video} canvas={canvas} rate={rate} label={duelId&&status==='align'&&setupLeft?
    'Duel · Align in '+setupLeft+'s':(duelId?'Fitness Duel · ':'Championship · ')+title(kind)}
    phase={status} move={move} progress={progress} countdown={countdown} hint={hint} score={score} goal={goal}
    left={hold?undefined:left} duration={seconds} lost={lost} stop={()=>cancel.current()}
    stopLabel={status==='align'?'Cancel camera':hold?'Finish hold':'Stop attempt'}/>;
}
