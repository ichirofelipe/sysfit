import { useMissionDay } from '../../services/useMissionDay';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Moon, ShieldCheck, Coffee } from 'lucide-react';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import { recoveryToday, type RecoveryToday } from '../../services/supabaseFatigue';
import type { FatigueDetail } from '../../domain/types';
import s from '../arena/Arena.module.css';

export function FatigueDetailScreen(){
  const today=useMissionDay();
  const user=useAuthStore(state=>state.currentUser?.id);
  const [result,setResult]=useState<[FatigueDetail,RecoveryToday]|null>();
  const [version,reload]=useState(0);
  useEffect(()=>{
    if(!user)return;
    let live=true;
    void Promise.all([services.fatigue.getFatigueDetail(user),recoveryToday()])
      .then(value=>{if(live)setResult(value);},()=>{if(live)setResult(null);});
    return ()=>{live=false;};
  },[user,version,today]);
  const [detail,log]=result??[];
  const peak=Math.max(1,...(detail?.weeklyHistory??[]).map(h=>h.level));
  return <div className={s.stack}>
    <div className={s.head}><Link className={s.back} to="/missions"><ChevronLeft/>Training</Link><span className={s.label}>Recovery</span></div>
    <h1>Fatigue status</h1>
    {detail && log?<>
      <section className={s.card}>
        <div className={s.head}><h2 style={{textTransform:'capitalize'}}>{detail.state}</h2><strong>{detail.value}%</strong></div>
        <div className={s.meter}><div style={{width:detail.value+'%'}}/></div>
        <p>{detail.effects.join(' · ')}</p>
        <small>SYSFIT calculates this game score from training and recovery logs.</small>
      </section>
      <section className={s.card}>
        <h2>Today’s recovery</h2>
        {(['sleep','rest'] as const).map(kind=>{
          const entry=log[kind];
          const title=kind==='sleep'?'Sleep':'Rest day';
          return entry?<div key={kind} className={s.row}>{title}<span>{kind==='sleep'?entry.choice+' h':entry.choice.replace('-',' ')}</span><b>−{entry.reduction} pts</b></div>:
            <Link key={kind} className={s.secondary} to={'/fatigue/'+kind}>{kind==='sleep'?<Moon/>:<Coffee/>}Log {title.toLowerCase()}</Link>;
        })}
        <small>One entry of each type per day. Resets at midnight UTC+8.</small>
      </section>
      <section className={s.card}>
        <h2>Last 7 days</h2>
        {detail.drivers.map(d=><div className={s.row} key={d.label}>{d.label}<b>{d.status}</b></div>)}
        <small>Training minutes per day</small>
        <div style={{display:'flex',gap:6}}>
          {detail.weeklyHistory.map(d=><div key={d.day} style={{flex:1,textAlign:'center',alignSelf:'end'}}>
            <small>{d.level}</small>
            <div style={{margin:'6px auto',borderRadius:5,width:'70%',height:2+70*d.level/peak,background:d.level?d.color:'#345479'}}/>
            <small>{d.day}</small></div>)}
        </div>
      </section>
    </>:result===null?<button className={s.secondary} onClick={()=>{setResult(undefined);reload(n=>n+1);}}>Can’t load recovery. Retry</button>:<p>Loading recovery…</p>}
    <Link className={s.secondary} to="/fatigue/injury"><ShieldCheck/>Movement restrictions</Link>
  </div>;
}
