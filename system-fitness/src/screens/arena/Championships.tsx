import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {CameraPlacement} from './CameraPlacement';
import { ArrowRight, Camera, ChevronRight, Crown, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { readActiveRestrictions } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { categories, championship, events, sports, stageFor, title, unit, type Category, type Competition, type Sport, type Stage } from '../../services/championship';
import { MOVES } from '../../lib/trials';
import { ChampionshipCamera } from './ChampionshipCamera';
import {useCameraTones} from './useCameraTones';
import s from './Arena.module.css';
import c from './Championships.module.css';

const tabs=['Events','Standings','Hall of Fame'] as const;
type Tab=typeof tabs[number];
const badge=(key:Category)=>'/arena/champ-'+key+'.svg';
function Leaderboard({data,history,busy,load}:{data:Competition;history:boolean;busy:boolean;load:(month:string,division:string)=>void}){
  const [category,setCategory]=useState<Category>('overall');
  const months=history?data.months:[data.season];
  const month=history?(data.boardMonth===data.season?months[0]:data.boardMonth):data.season;
  const rows=month===data.boardMonth?data.rows.filter(row=>row.event===category):[];
  const leader=rows.filter(r=>r.place===1);
  return <section className={s.card}>
    <div className={s.head}><h2>{history?'Hall of Fame':'Live standings'}</h2>
      <button className={s.back} disabled={busy||!month} onClick={()=>load(month,data.boardDivision)} aria-label="Refresh standings"><RefreshCw size={17}/></button>
    </div>
    {history&&!months.length?<p>The first winners will appear here after the monthly reset. Tied winners each earn a title.</p>:<>
      <div className={c.filters}>
        <select aria-label="Event" value={category} onChange={e=>setCategory(e.target.value as Category)}>
          {categories.map(k=><option key={k} value={k}>{title(k)}</option>)}</select>
        <select aria-label="Division" disabled={busy} value={data.boardDivision} onChange={e=>load(month,e.target.value)}>
          {['Open','Elite','Apex'].map(d=><option key={d}>{d}</option>)}</select>
        {history&&<select aria-label="Month" disabled={busy} value={month} onChange={e=>load(e.target.value,data.boardDivision)}>
          {months.map(m=><option key={m}>{m}</option>)}</select>}
      </div>
      <div className={c.leader}><img src={badge(category)} alt=""/><div>
        <span className={s.label}>{month} · {history?'Champion':'Leading'}</span>
        <h2>{busy?'Loading…':leader.length>1?leader.length+' tied for first':leader[0]?.name??'No scores yet'}</h2>
        {leader.length>0 && <b>{leader[0].score} {unit(category)}</b>}
      </div></div>
      {!busy && rows.map((r,i)=><div className={s.row} key={i}>
        <span className={c.place}>#{r.place}</span><span>{r.me?<strong>You</strong>:r.name}</span>
        <b>{r.score} {unit(category)}</b></div>)}
      {!rows.length && !busy && <p>{category==='overall'?'Score in all four events to qualify for Overall.':'No results in this division.'}</p>}
      <small>Top 10 places and your result. Equal scores share a place. Private names are hidden.</small>
    </>}
    <Link className={s.secondary} to="/profile/achievements?view=trophies">Equip championship titles <ArrowRight/></Link>
  </section>;
}

function EventPicker({data,open,choose,start,stop,busy}:{data:Competition;open:Sport|null;choose:(k:Sport)=>void;start:(stage:Stage)=>void;stop:(expired:boolean)=>void;busy:boolean}){
  const active=data.active;
  const [clock,setClock]=useState(0);
  useEffect(()=>{
    if(!active)return;
    const offset=Date.parse(data.now)-Date.now();
    const tick=()=>setClock(Date.now()+offset);
    const interval=setInterval(tick,300);
    tick();
    return ()=>clearInterval(interval);
  },[active,data.now]);
  const selected=active?.event??open;
  const detail=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(selected)detail.current?.scrollIntoView?.({block:'center'});
  },[selected,active?.nonce]);
  const stage=selected?stageFor(selected,data):null;
  const wait=active?.ready?Math.max(0,Math.ceil((Date.parse(active.ready)-clock)/1000)):0;
  const expires=active?Math.max(0,Math.ceil((Date.parse(active.expires)-clock)/1000)):0;
  const locked=stage && restrictedMoves(selected==='survival'?['squat','push','plank']:[stage.move],readActiveRestrictions()).length>0;
  return <>
    <div className={c.grid}>
      {sports.map(k=><button key={k} className={c.event} aria-pressed={selected===k} disabled={!!active && k!==selected}
        onClick={()=>choose(k)}>
        <img src={badge(k)} alt=""/><span><b>{title(k)}</b><small>{events[k].objective}</small></span>
        <span className={c.best}>{data.best[k]?data.best[k]+' '+unit(k):'No score'}</span>
        <span className={c.tries}>{3-(data.attempts[k]??0)} left <ChevronRight size={13}/></span>
      </button>)}
    </div>
    {selected && stage && <section ref={detail} className={s.card}>
      <div className={s.head}><h2>{title(selected)}</h2><span className={s.label}>
        {active?'In progress':(data.attempts[selected]??0)+' / 3 used'}</span></div>
      {selected==='survival'?<>
        <p>Complete squats, push-ups and a forearm plank in order. Each stage has 45 seconds. Rest for 15 seconds, then start within 60 seconds. Only full rounds count.</p>
        <strong>Round {active?.round??1} · Stage {active?.leg??1}/3 · {MOVES[stage.move].name} × {stage.goal} {MOVES[stage.move].unit}</strong>
        <small>Start at 5 squats, 3 push-ups and 10 seconds. Add 2 reps and 5 seconds each round up to 24, 20 and 35. Continue until you stop or miss a target.</small>
      </>:<p>{selected==='endurance'?'Hold a single forearm plank. The first break ends the attempt. Every 30 seconds is saved while you hold.':'Complete as many controlled '+(selected==='speed'?'squats':'push-ups')+' as you can in 60 seconds. Stay in frame for the full minute, including rests.'}</p>}
      <small>{MOVES[stage.move].cue} Stop if you feel pain or dizziness.</small>
      <CameraPlacement key={stage.move} move={stage.move}/>
      {active && <small>{active.score} {unit(selected)} saved · {expires}s until expiry</small>}
      <small>Your result enters the standings {data.shared?'under your hunter name':'anonymously'}. Each division winner earns a permanent title and frame.</small>
      {locked?<Link className={s.secondary} to="/fatigue/injury">Movement restricted · Review settings</Link>:
        active&&(!expires||!active.ready)?<p>{expires?'Camera session interrupted. End this attempt to try again.':'Time expired. Refresh for your saved score.'}</p>:
        <button className={s.action} disabled={busy||!!wait||(active?!expires:(data.attempts[selected]??0)>=3)} onClick={()=>start(stage)}>
          <Camera/>{wait?'Rest · '+wait+'s':active?'Start next stage':(data.attempts[selected]??0)>=3?'No attempts left':'Set up camera'}
        </button>}
      {active?<button className={s.secondary} disabled={busy} onClick={()=>stop(!expires)}>{expires?'End attempt and keep score':'Refresh scores'}</button>:
        <small>Hold the starting pose for 3 seconds to begin. Starting uses an attempt, even if you leave or lose tracking. Only angle samples and timing go to the server. No video is uploaded.</small>}
    </section>}
    <details className={s.fold}><summary>Scoring and rewards</summary>
      <p>First attempt locks your division for the month. Open covers E–B, Elite A–S and Apex SS–Monarch. You get three attempts per event, with your best score counting. Finish before the monthly reset at 00:00 UTC+8.</p>
      <p>Score in every event to enter Overall. Each event gives 1,000 × your best ÷ the division best, rounded to the nearest point. Scores can change as records improve.</p>
      <p>First place in each category earns a permanent title, trophy and matching frame at reset. Pin it first in Achievements to wear it.</p>
      <p>Results appear in the standings and Hall of Fame. {data.shared?'Your name is visible.':'Your name is hidden.'} Camera checks measure movement and cannot prove identity.</p>
      <Link className={s.back} to="/arena?mode=season">Manage result sharing in Season Pass</Link>
    </details>
  </>;
}

export function Championships(){
  const {enableAudio,tone}=useCameraTones();
  const owner=useAuthStore(s=>s.currentUser?.id)??'';
  const [params]=useSearchParams();
  const [tab,setTab]=useState<Tab>(params.get('history')?'Hall of Fame':'Events');
  const [data,setData]=useState<Competition>();
  const [open,choose]=useState<Sport|null>(null);
  const [stage,start]=useState<Stage>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const load=useCallback(async(month?:string,division?:string,stopNonce?:string)=>{
    setBusy(true);setError('');
    try{
      const result=await championship(owner,stopNonce?'stop':'view',{nonce:stopNonce,month,division});
      setData(result);
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  },[owner]);
  useEffect(()=>{
    let mounted=true;
    void championship(owner,'view').then(async result=>{
      if(mounted&&params.get('history')&&result.months.length)
        result=await championship(owner,'view',{month:result.months[0]});
      if(mounted)setData(result);
    }).catch(e=>{if(mounted)setError(e.message);});
    return ()=>{mounted=false;};
  },[owner,params]);
  const done=useCallback((next?:Competition,notice?:string)=>{
    start(undefined);
    if(!next){setMessage(notice??'');void load();return;}
    setData(next);setError('');choose(null);window.scrollTo?.(0,0);
    const outcome=next.outcome;
    setMessage(outcome?.passed?'Stage cleared · '+outcome.score+' full rounds saved':
      outcome?title(outcome.event)+' · '+outcome.score+' '+unit(outcome.event)+' recorded':notice??'');
  },[load]);
  if(stage)return <ChampionshipCamera owner={owner} stage={stage} done={done} tone={tone}/>;
  const progress=sports.filter(k=>data?.best[k]).length;
  return <>
    <div className={c.hero}>
      <div><span className={s.label}>{data?data.season+' · '+data.division+' division':'Monthly competition'}</span>
        <h1>Championships</h1>
        <span className={c.total}><Crown size={16}/>{data?.best.overall!=null?data.best.overall+' / 4,000 pts':progress+' / 4 events scored'}</span>
      </div><img src={badge('overall')} alt=""/>
    </div>
    {error && <button className={s.secondary} onClick={()=>void load()}>{error} Retry</button>}
    {data && <>
      <div className={s.tabs}>{tabs.map(t=><button key={t} disabled={busy} aria-pressed={tab===t} onClick={()=>{
        setTab(t);
        if(t!=='Events')void load(t==='Standings'?data.season:data.months[0],data.division);
      }}>{t}</button>)}</div>
      {tab==='Events'?<>
        <div className={c.note}><ShieldCheck size={18}/>Camera checked · 3 tries each · Best counts</div>
        {message&&<div role="status" className={c.notice}>{message}</div>}
        <EventPicker data={data} open={open} choose={key=>{choose(key);setMessage('');}} start={next=>{enableAudio();start(next);}}
          busy={busy} stop={expired=>void load(undefined,undefined,expired?undefined:data.active?.nonce)}/>
      </>:<Leaderboard key={tab} data={data} history={tab==='Hall of Fame'} busy={busy} load={load}/>}
    </>}
  </>;
}
