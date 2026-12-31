import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft,Camera,MapPin,Navigation,ShieldCheck} from 'lucide-react';
import {Hub} from '../../components/Hub/Hub';
import {formatTime} from '../../lib/distanceTest';
import {checkpoint,checkKeys,checks,type Assessment,type useAssessment} from '../../services/hunterAssessment';
import {getSafeSubstituteForRestrictions,readActiveRestrictions} from '../../services/sessionPersistence';
import {trackSpeedRun} from '../../services/speedRun';
import {RecordDetail} from './RecordDetail';
import {useCameraTones} from './useCameraTones';
import s from './Arena.module.css';
import a from './Assessment.module.css';

type Props={
  owner:string;data:Assessment;rules:NonNullable<Assessment['speedRun']>;
  request:ReturnType<typeof useAssessment>['request'];now:number;
};

export function OutdoorSpeed({owner,data,rules,request,now}:Props){
  const {enableAudio,tone}=useCameraTones();
  const active=useRef<AbortController|null>(null);
  const [phase,setPhase]=useState<'idle'|'finding'|'running'|'saving'|'resetting'>('idle');
  const [message,tell]=useState('');
  const [result,setResult]=useState({seconds:0,metres:0});
  const record=data.records?.speed;
  const locked=record && Date.parse(record.next)>Math.max(now,Date.parse(data.serverTime));
  const restricted=getSafeSubstituteForRestrictions('Run intervals',readActiveRestrictions()).restricted;
  const stage=data.stage;
  const busy=phase!=='idle';
  useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);

  async function reset(){
    setPhase('resetting');tell('');
    try{
      if(stage?.nonce && Date.parse(stage.expires)>now)await request('retry',{nonce:stage.nonce});
      else await request();
    }catch(e){tell((e as Error).message);}
    finally{setPhase('idle');}
  }

  async function start(){
    if(active.current || busy || stage || locked || restricted)return;
    enableAudio();
    const controller=new AbortController();
    active.current=controller;
    let nonce='',submitting=false;
    const signal=controller.signal;
    setPhase('finding');tell('Finding precise GPS. Wait for the start tone.');
    setResult({seconds:0,metres:0});
    try{
      const frames=await trackSpeedRun({
        signal,tone,
        begin:async()=>{
          const fresh=await request('begin',{protocol:'individual',stage:4,speedMethod:'run',speedSeconds:rules.seconds});
          if(!fresh.stage?.nonce)throw Error('No active Speed test. Reload and try again.');
          nonce=fresh.stage.nonce;
          if(signal.aborted)await request('retry',{nonce});
        },
        checkpoint:samples=>checkpoint(owner,nonce,samples),
        progress:(seconds,metres)=>{
          setPhase('running');
          tell(seconds===60?'Finishing GPS check…':'Run in progress');
          setResult(prev=>prev.seconds===seconds && prev.metres===metres?prev:{seconds,metres});
        },
      });
      if(signal.aborted)throw Error('Run stopped. No score submitted.');
      submitting=true;setPhase('saving');tell('Saving your run…');
      const saved=await request('submit',{nonce,frames});
      const latest=saved.records?.speed?.recent[0];
      if(!latest || latest.rules!==4)throw Error('Check your record to confirm the result.');
      tell('Run saved · '+latest.raw+' m · Speed '+latest.rating+'/'+(latest.cap??100));
    }catch(e){
      controller.abort();
      if(nonce && !submitting)await request('retry',{nonce}).catch(()=>{});
      else if(active.current && submitting)await request().catch(()=>{});
      tell((e as Error).message);
    }finally{
      active.current=null;
      setPhase('idle');
    }
  }

  return <Hub><div className={a.page}>
    <div className={s.head}>
      <Link className={s.back} to="/recalibration"><ArrowLeft/>All tests</Link>
      <span className={s.label}>Official test</span>
    </div>
    <h1>Speed</h1>
    <section className={s.card}>
      <div className={s.head}><h2>Outdoor run</h2><span className={s.tag}><MapPin size={15}/>GPS · {rules.seconds}s</span></div>
      {busy && phase!=='resetting' && <div className={a.gps}>
        <Navigation/><b>{result.metres} m</b><span>{formatTime(result.seconds)} / 1:00</span>
      </div>}
      {message && <p className={a.notice} role="status">{message}</p>}
      {busy?(phase==='running' || phase==='finding') && <button className={s.secondary} onClick={()=>active.current?.abort()}>Stop run</button>:
        stage && stage.index!==4?<Link className={s.secondary} to={'/recalibration?test='+checkKeys[stage.index-1]}>Review interrupted {checks[stage.index-1].name} test</Link>:
        stage?<button className={s.secondary} onClick={reset}>Reset interrupted Speed test</button>:
        locked?<p>Speed recorded today. Both tests reopen at midnight UTC+8.</p>:<>
          <p>Cover distance in one minute. Earn one point per {rules.meters===(data.ratingCap??100)?'metre':'3 metres'}, up to {data.ratingCap??100} at {rules.meters} m.</p>
          <p>Choose a clear, traffic-free path. Warm up first. Keep SYSFIT open and carry your phone securely. Tones mark the start and finish.</p>
          {restricted?<Link className={s.secondary} to="/fatigue/injury">Paused · Review movement restrictions</Link>:
            <button className={s.action} onClick={start}><Navigation/>Start outdoor run</button>}
          <small className={a.privacy}><ShieldCheck size={18}/>Your route stays on this device. Only elapsed time, distance and GPS accuracy go to the server.</small>
          <small>One Speed result per day. Finishing saves automatically, even if your rating drops. Your last two outdoor runs set your running score.</small>
        </>}
    </section>
    {!busy && <>
      {!locked && !stage && <Link className={s.secondary} to="/recalibration?test=speed&method=squat"><Camera/>Use squats instead · Max {rules.squatCap}/{data.ratingCap??100}</Link>}
      {record && <RecordDetail record={record} index={3}/>}
      <Link className={s.back} to="/recalibration?mode=outdoor&duration=60">Practice run · No score changes</Link>
    </>}
  </div></Hub>;
}
