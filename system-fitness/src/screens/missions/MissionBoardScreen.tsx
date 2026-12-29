import {useAssessment,recommendation} from '../../services/hunterAssessment';
import {TrainingRewards} from './TrainingRewards';
import { resolveArt } from '../../lib/hunterArt';
import {nativeReminders,savedTime,scheduleTraining} from '../../services/trainingNotifications';
import { TrainingProgram } from './TrainingProgram';
import { daysSinceTraining } from '../../services/returnTraining';
import { RETURN_PROTOCOL_DAYS } from '../../lib/formulas';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { trainingCalendar } from '../../lib/reminders';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChartNoAxesCombined, ChevronRight, HeartPulse, ShieldCheck } from 'lucide-react';
import { Hub } from '../../components/Hub/Hub';
import { readFatigue, readActiveRestrictions, readPendingCalibration, readProgression, persistPreferredMissionLoadout } from '../../services/sessionPersistence';
import { useSessionStore } from '../../stores/useSessionStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { restartDemo, defaultDays, savePreferences } from '../../services/arena';
import { labels, weekPlan, nextPractice } from '../../lib/plan';
import { workoutArt } from '../../lib/workoutArt';
import { SESSION_ARCHETYPES } from '../../lib/sessionFocus';
import t from './Training.module.css';
import { benchmarkLink, missedStage } from '../../lib/examProgress';
import { MOVES } from '../../lib/trials';
import { EQUIPMENT_ORDER, EQUIPMENT_CATALOG } from '../../lib/equipmentCatalog';
import type { EquipmentItemId } from '../../domain/types';
import { MissionList } from './MissionList';
import { useRecord } from '../arena/useRecord';
import { Activity } from '../home/ActivityPanels';
import s from '../arena/Arena.module.css';

const names=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const presets:Record<string,EquipmentItemId[]>={
  Home:['bodyweight','resistance-bands'],Gym:EQUIPMENT_ORDER,Outdoors:['bodyweight'],
};
function Setup({initial,reload}:{initial:number[];reload:()=>void}) {
  const [days,setDays]=useState(initial);
  const [time,setTime]=useState(()=>savedTime()||'18:00');
  const [remind,setRemind]=useState(()=>!!savedTime());
  const [gear,setGear]=useState(readProgression().preferredMissionLoadoutItemIds);
  const [status,setStatus]=useState('');
  const [saving,setSaving]=useState(false);
  async function save() {
    setSaving(true);setStatus('');
    try {
      await persistPreferredMissionLoadout(gear);
      await savePreferences({days});
      if(nativeReminders()){
        try{await scheduleTraining(days,remind?time:'');}
        catch(err){setStatus('Training plan saved. '+(err instanceof Error?err.message:'Check notification permissions.'));return;}
      }
      setStatus(remind?'Preferences saved. Reminders scheduled on this device.':'Training preferences saved.');reload();
    } catch {setStatus('Could not save all settings. Please retry.');}
    finally {setSaving(false);}
  }
  return <section className={s.card}>
    <h2>Training days</h2>
    <div className={s.choices}>{names.map((day,i)=><button key={day} aria-pressed={days.includes(i+1)}
      onClick={()=>setDays(days.includes(i+1)?days.filter(d=>d!==i+1):[...days,i+1])}>{day}</button>)}</div>
    <p>Planned rest protects your streak. Schedule changes apply from today and leave earlier dates unchanged.</p>
    <h2>Available equipment</h2>
    <p>Choose what you actually have access to. All equipment is free.</p>
    <div className={s.choices}>{Object.entries(presets).map(([name,items])=><button key={name} onClick={()=>setGear(items)}>{name}</button>)}</div>
    <div className={s.choices}>{EQUIPMENT_ORDER.map(item=><button key={item} aria-pressed={gear.includes(item)}
      disabled={item==='bodyweight'} onClick={()=>setGear(gear.includes(item)?gear.filter(g=>g!==item):[...gear,item])}>{EQUIPMENT_CATALOG[item].name}</button>)}</div>
    {nativeReminders() && <>
      <label><input type="checkbox" checked={remind} onChange={e=>setRemind(e.target.checked)}/> Remind me on training days</label>
      {remind && <label>Device local time <input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>}
      <small>Changes apply when you save. Logging out turns off reminders.</small>
    </>}
    <button className={s.action} disabled={!days.length || saving || (remind && !time)} onClick={save}>{saving?'Saving…':'Save preferences'}</button>
    {status && <p role="status">{status}</p>}
    <details className={s.fold}>
      <summary>Weekly calendar reminders</summary>
      <div className={s.stack} style={{paddingBottom:14}}>
        <p>Import a recurring 15-minute training slot on the selected days. Your calendar handles the five-minute reminder in local time. Schedule changes won’t sync automatically.</p>
        <label>Start time <input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
        {days.length>0 && time && <a className={s.secondary} download="sysfit-training.ics"
          href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(trainingCalendar(days,time))}>Download calendar file</a>}
      </div>
    </details>
  </section>;
}

export function MissionBoardScreen() {
  const user=useAuthStore(state=>state.currentUser);
  const [params,setParams]=useSearchParams();
  const tab=params.get('tab')??'plan';
  const {record,reload,error,today}=useRecord();
  const fatigue=readFatigue();
  const practice=nextPractice(record?.runs??[],today,record?.practiced);
  const missed=missedStage(record?.runs??[]);
  const checked=missed && record?.stats?.records?.[missed.move]?.since_exam;
  const recheck=missed && !practice && (checked??0)<missed.goal ? missed : undefined;
  const achieved=practice?.trial.mode==='rank'?Math.max(practice.achieved,checked??0):practice?.achieved??0;
  const restricted=practice && restrictedMoves([practice.move],readActiveRestrictions()).length>0;
  const plan=weekPlan(user?.fitnessGoal??'general',record?.days??defaultDays,record?.runs??[],today,fatigue.value,record?.practiced);
  const assessment=useAssessment();
  const day=plan.find(d=>d.key===today)!;
  const canSuggest=!day.rest && fatigue.value<=75 && !readActiveRestrictions().length;
  const suggestion=canSuggest && assessment.data && recommendation(assessment.data);
  const progression=readProgression();
  const session=useSessionStore(state=>state.sessionV3);
  return <Hub><div className={s.layout}>
    <div className={s.stack}>
      <div className={s.head}><h1>Training</h1><Link className={s.back} to="/fatigue"><HeartPulse/>Fatigue {Math.round(fatigue.value)}%</Link></div>
      <div className={s.tabs}>{['Train','Weekly','Activity','Setup'].map(t=><button key={t} aria-pressed={tab===(t==='Train'?'plan':t.toLowerCase())}
        onClick={()=>setParams({tab:t==='Train'?'plan':t.toLowerCase()},{replace:true})}>{t}</button>)}</div>
      {error && <button className={s.secondary} onClick={reload}>{error} Retry</button>}
      {tab==='weekly' && <TrainingProgram stats={record?.stats} key={user?.id+today} tab={tab}/>}
      {tab==='activity'?<Activity key={user?.id+today} today={today}/>:
        tab==='setup'?record?.legacy?<p>{restartDemo}</p>:record && <Setup initial={record.days} reload={reload}/>:
        tab==='weekly'?<MissionList paid={!!assessment.data?.reward} filter="weekly"/>:<>
          {session && session.phase !== 'pre-session' ?
            <Link className={s.action} to={'/session/'+session.missionId}>{session.phase==='summary'?'Finish saving':'Resume'} {session.missionTitle}<ChevronRight/></Link> :
          <MissionList paid={!!assessment.data?.reward} filter="daily" portrait={resolveArt(record?.art,progression.rank,user?.sex)}
            note={day.rest ? 'Rest day · Optional mobility' : fatigue.value>75 ? 'Reduced load for recovery' :
              day.focus && !restricted ? 'Practice ' + MOVES[day.focus].name.toLowerCase() : undefined}/>}
          <TrainingRewards assessment={assessment} canSuggest={canSuggest}/>
          {!readPendingCalibration() && <TrainingProgram key={user?.id+today} tab="plan"/>}
          {!session && !readPendingCalibration() && daysSinceTraining(fatigue.lastSessionAt)>=RETURN_PROTOCOL_DAYS &&
            <Link className={s.secondary} to="/fatigue/return">Returning after a break? Try a shorter workout<ChevronRight/></Link>}
          {recheck && !readPendingCalibration() && <section className={s.card+' '+s.accent}>
            <span className={s.label}>Rank {recheck.target} · Preparation logged</span>
            <h2>{MOVES[recheck.move].name} · {Math.max(recheck.amount,checked??0)} / {recheck.goal} {MOVES[recheck.move].unit}</h2>
            <p>You trained the missed movement. Check it on camera when you’re ready to measure your progress.</p>
            {restrictedMoves([recheck.move],readActiveRestrictions()).length
              ? <Link className={s.secondary} to="/fatigue/injury">Paused · Review restrictions</Link>
              : <Link className={s.secondary} to={benchmarkLink(recheck.move)}>Measure progress</Link>}
            <Link className={s.back} to="/arena?mode=rank">Review exam preparation</Link>
          </section>}
          {practice && !readPendingCalibration() && <section className={s.card+' '+s.accent}>
            <div className={s.head}><span className={s.label}>Exam preparation</span><b>{achieved} / {practice.goal} {MOVES[practice.move].unit}</b></div>
            <h2>{MOVES[practice.move].name}</h2>
            <div className={s.meter}><div style={{width:100*achieved/practice.goal+'%'}}/></div>
            <p>{restricted?'This movement is paused by your restrictions. Your exam focus will stay on file.':day.focus?'Today’s session focuses on '+labels[day.type].toLowerCase()+'.':'Your next available training day will prioritize this movement.'}</p>
            <small>Complete the movement in a full workout, then check your progress with a camera benchmark. Private drills stay on this device.</small>
            <Link className={s.secondary} to={'/arena?mode='+practice.trial.mode}>Review trial</Link>
            {!restricted && practice.trial.mode==='rank' && <Link className={s.secondary} to={benchmarkLink(practice.move)}>Measure progress</Link>}
            {!restricted && <Link className={s.back} to={'/exam/active?practice=camera&move='+practice.move}>Practice with camera</Link>}
          </section>}
          {!readPendingCalibration() && <section className={t.workouts}>
            <h2>Choose a workout</h2>
            <div className={t.tiles}>
              {[...SESSION_ARCHETYPES].sort((a,b)=>Number(!!suggestion && b.id===suggestion.kind)-Number(!!suggestion && a.id===suggestion.kind)).map(({id}) => <Link key={id} to="/session/focus"
                state={{missionId:'general-training',archetype:id,loadoutItemIds:progression.preferredMissionLoadoutItemIds}}>
                <img src={workoutArt(id)} width="720" height="480" decoding="async" alt="" />
                <span>{suggestion && id===suggestion.kind?'★ ':''}{id==='cardio-endurance'?'Cardio':labels[id]}</span><ChevronRight size={16} aria-hidden />
              </Link>)}
            </div>
          </section>}
        </>}
    </div>
    <aside className={s.stack}>
      {tab!=='setup' && <details className={t.schedule} open={tab==='weekly' || window.matchMedia?.('(min-width: 840px)').matches} key={tab}>
        <summary><CalendarDays size={20}/>Weekly schedule<ChevronRight size={18}/></summary>
        <div className={s.rows}>{plan.map((d,i)=><div className={s.row} key={d.key}>
          {d.key===today?<strong>Today</strong>:names[i]}<b>{d.rest?'Rest':labels[d.type]}</b></div>)}</div>
        <div className={s.head}><small>UTC+8</small><button className={s.back} onClick={()=>setParams({tab:'setup'})}>Edit schedule</button></div>
      </details>}
      {tab==='activity' && <TrainingProgram key={user?.id+today} tab={tab}/>}
      {tab==='activity' && <Link className={s.secondary} to="/stats"><ChartNoAxesCombined/>Training stats</Link>}
      <Link className={s.secondary} to="/fatigue/injury"><ShieldCheck/>Movement restrictions</Link>
    </aside>
  </div></Hub>;
}
