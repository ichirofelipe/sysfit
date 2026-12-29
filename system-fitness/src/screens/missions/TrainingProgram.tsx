import { benchmarkLink, examProgress, prepState } from '../../lib/examProgress';
import { MOVES, getTrial } from '../../lib/trials';
import { readActiveRestrictions, readFatigue, readProgression } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import type { Journal } from '../../services/arena';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Target } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { exerciseChange, loadProgramRules, loadTrainingProgress, phases, startTrainingCycle, setSummary, weekReview, type TrainingProgress } from '../../services/trainingProgram';
import s from '../arena/Arena.module.css';
import p from './Program.module.css';

function Records({data}:{data:TrainingProgress}){
  const [query,setQuery]=useState('');
  const matches=data.exercises.filter(e=>e.name.toLowerCase().includes(query.toLowerCase().trim()));
  return <section className={s.card}>
    <div className={s.head}><h2>Exercise records</h2><span className={s.tag}>{data.exercises.length} movements</span></div>
    {data.exercises.length===0?<p>Log a main set to see your previous results, best set and weights here.</p>:<>
      <input type="search" aria-label="Find an exercise" className={p.search} placeholder="Find an exercise" value={query} onChange={e=>setQuery(e.target.value)}/>
      {!matches.length && <p>No matching exercises.</p>}
      <div className={p.list}>{matches.map(e=>{
        const unit=e.timed?'s':' reps';
        return <details key={e.name+unit}>
          <summary><span>{e.name}<small>Best set · {e.best}{unit}{e.heaviest!=null && e.heaviest>0?' · Heaviest '+e.heaviest+' kg':''}</small></span><ChevronRight size={17}/></summary>
          <small>{exerciseChange(e)}</small>
          {e.entries.map((entry,i)=><div key={i} className={p.entry}>
            <small>{i===0?'Last · ':''}{entry.day} · {entry.done?'Completed':'Partial'} · Goal {entry.sets} × {entry.target}</small>
            {setSummary(entry,e.timed)}
          </div>)}
        </details>;
      })}</div>
      <small>Up to five recent entries per exercise. Open a date in Activity for the full log. Training records are separate from Arena scores.</small>
    </>}
  </section>;
}

function ChallengeGoal({stats,review}:{stats:Journal;review:boolean}){
  const trial=getTrial(readProgression().rank,'rank','');
  if(!trial)return <Link className={s.secondary} to="/arena?mode=practice">Review camera benchmarks</Link>;
  const blocked=restrictedMoves(trial.movements,readActiveRestrictions());
  const {focus,met,rows}=examProgress(trial,stats.latest,stats.records??{},blocked);
  const tired=readFatigue().value>75;
  return <div className={s.rows}>
    <span className={s.label}>Rank {trial.target} · {met} / {rows.length} targets met</span>
    {tired?<Link className={s.secondary} to="/fatigue">Review recovery</Link>:
      focus?<><p>{MOVES[focus.move].name} · {focus.measured} / {focus.goal} {MOVES[focus.move].unit} in your best recent set</p>
        {review?<Link className={s.secondary} to={benchmarkLink(focus.move)}>Recheck on camera</Link>:
          <Link className={s.secondary} to="/session/focus" state={prepState(focus.move)}>Train {MOVES[focus.move].name.toLowerCase()}</Link>}</>:
      blocked.length?<Link className={s.secondary} to="/fatigue/injury">Review restrictions</Link>:
      <Link className={s.secondary} to="/exam/active?mode=rank&practice=mock">Rehearse all {trial.goals.length} stages</Link>}
    <Link className={s.back} to="/arena?mode=rank">Review rank preparation<ChevronRight/></Link>
  </div>;
}

export function TrainingProgram({tab,stats}:{tab:string;stats?:Journal}){
  const goal=useAuthStore(state=>state.currentUser?.fitnessGoal)??'general';
  const [data,setData]=useState<TrainingProgress>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [revision,reload]=useState(0);
  const [selected,setSelected]=useState<number>();
  useEffect(()=>{
    let live=true;
    const request=tab==='plan'
      ?loadProgramRules().then(rules=>({...rules,exercises:[],weeks:[]}))
      :loadTrainingProgress();
    request.then(result=>{if(live)setData(result);},()=>{if(live)setError('Program unavailable. Check your connection and database version.');});
    return ()=>{live=false;};
  },[revision,tab]);
  async function start(){
    setBusy(true);
    try{
      await startTrainingCycle();
      setSelected(undefined);
      setData(await loadTrainingProgress());
    }catch{setError('Could not confirm your program.');}
    finally{setBusy(false);}
  }
  if(error)return <button className={s.secondary} onClick={()=>{setError('');reload(n=>n+1);}}>{error} Retry</button>;
  if(!data)return <small>Loading training records…</small>;
  if(tab==='activity')return <Records data={data}/>;
  const current=Math.min(4,data.week||1);
  const active=data.week>0 && data.week<=4;
  const phase=phases[current-1];
  const index=selected??current;
  if(tab==='plan')return <Link to="/missions?tab=weekly" className={p.strip}>
    <Target size={22}/><span><small>{active?'Week '+current+' of 4 · '+goal.replace('-',' '):'Training program'}</small>
      {active?phase.title:data.week?'View your final review':'Start a four-week program'}</span><ChevronRight size={18}/>
  </Link>;
  const week=data.weeks[index];
  if(!week)return <small>Loading review…</small>;
  return <section className={s.card+' '+s.accent}>
    <div className={s.head}><span className={s.label}>{goal.replace('-',' ')} · 4 weeks</span><span className={s.tag}>{active?'Week '+current:data.week?'Complete':'Optional'}</span></div>
    <h2>{active?phase.title:data.week?'Program complete':'Build toward your next rank'}</h2>
    <p>{active?phase.detail:data.week?'Review your last four weeks before starting a new cycle. Your exercise records carry over.':'Follow your training days and equipment choices. Each week lasts seven days, starting from enrollment.'}</p>
    <ol className={p.track}>{phases.map((part,i)=><li key={part.title} aria-current={active && current===i+1?'step':undefined} data-past={data.week>i+1}>
      <b>0{i+1}</b>{part.title}</li>)}</ol>
    {!active && <button disabled={busy} onClick={start} className={s.action}>{busy?'Starting…':data.week?'Start another program':'Start program'}</button>}
    {active && current>=3 && stats && <ChallengeGoal stats={stats} review={current===4}/>}
    <div className={s.head}><h2>Weekly review</h2>
      {current>1 && <select className={p.select} aria-label="Review week" value={index} onChange={e=>setSelected(Number(e.target.value))}>
        {phases.slice(0,current).map((part,i)=><option key={i} value={i+1}>Week {i+1} · {part.title}</option>)}</select>}
    </div>
    <small>From {week.first_day} · UTC+8 · Training only</small>
    <div className={p.stats}>{[[week.active,'Active days'],[week.sessions,'Workouts'],[week.sets,'Main sets']].map(([n,label])=>
      <div key={label}><strong>{n}</strong><small>{label}</small></div>)}</div>
    <p>{weekReview(week,data.weeks[index-1])}</p>
    <Link className={s.back} to="/missions?tab=activity">Exercise records<ChevronRight/></Link>
  </section>;
}
