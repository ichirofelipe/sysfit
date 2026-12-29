import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ChevronLeft } from 'lucide-react';
import { services } from '../../services';
import { getLocalMissionDayKey, readFatigue } from '../../services/sessionPersistence';
import { activeSensorRepository } from '../../services/sensorRepository';
import { logSupabaseSleepSession } from '../../services/supabaseFatigue';
import { useAuthStore } from '../../stores/useAuthStore';
import type { RestType } from '../../domain/types';
import s from '../arena/Arena.module.css';

const sleepOptions=[
  ['4','Under 5 hours',4],['5.5','5 to under 7 hours',10],['8','7 to 9 hours',16],['10','Over 9 hours',10],
] as const;
const restOptions=[
  ['active-recovery','Active recovery',14],['passive-rest','Passive rest',10],['full-rest','Full rest day',18],
] as const;

export function RecoveryLog({kind}:{kind:'rest'|'sleep'}){
  const user=useAuthStore(state=>state.currentUser?.id);
  const navigate=useNavigate();
  const sleep=kind==='sleep';
  const [day]=useState(()=>getLocalMissionDayKey());
  const last=readFatigue().lastSessionAt;
  const activeToday=!!last && getLocalMissionDayKey(new Date(last))===day;
  const [selected,select]=useState<string>();
  const [sensor,setSensor]=useState<string>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!sleep)return;
    let live=true;
    void activeSensorRepository.getLastNightSleep().then(session=>{
      if(!live || !session || session.durationMinutes<=0)return;
      const hours=session.durationMinutes/60;
      const choice=hours<5?'4':hours<7?'5.5':hours<=9?'8':'10';
      setSensor(choice);
      select(current=>current??choice);
    }).catch(()=>{ /* Manual entry remains available. */ });
    return ()=>{live=false;};
  },[sleep]);

  async function save(){
    if(!user || !selected || saving)return;
    setSaving(true);setError('');
    try{
      if(sleep)await logSupabaseSleepSession(user,Number(selected),day);
      else await services.fatigue.logRestDay(user,selected as RestType,day);
      navigate('/fatigue',{replace:true});
    }catch(e){
      setError(e instanceof Error?e.message:'Could not confirm recovery. Retry or check your recovery log.');
      setSaving(false);
    }
  }

  return <div className={s.stack}>
    <div className={s.head}><Link className={s.back} to="/fatigue"><ChevronLeft/>Recovery</Link><span className={s.label}>{day} · UTC+8</span></div>
    <h1>{sleep?'Last night’s sleep':'Today’s rest'}</h1>
    <section className={s.card}>
      <p>Choose one entry for today. The reduction applies once and stops at zero fatigue.</p>
      {(sleep?sleepOptions:restOptions.filter(([key])=>!activeToday || key!=='full-rest')).map(([key,label,points])=><button key={key}
        className={selected===key?s.action:s.secondary} aria-pressed={selected===key} disabled={saving}
        style={{justifyContent:'space-between',textAlign:'left'}} onClick={()=>select(key)}>
        <span>{label}{sensor===key?' · Device estimate':''}</span>
        {selected===key && <Check/>}<span style={{whiteSpace:'nowrap'}}>−{points} pts</span>
      </button>)}
      <small>{sleep?'Your manual log uses an estimate of '+(selected?selected+' hours':'the selected duration')+'.':'Full rest requires a day without logged exercise. A later workout or scored movement cancels that credit. Scheduled days off already protect your streak.'}</small>
      {error && <p role="alert">{error}</p>}
      <button className={s.action} disabled={!selected || saving} onClick={()=>void save()}>{saving?'Saving…':sleep?'Save sleep':'Save rest day'}</button>
    </section>
  </div>;
}
