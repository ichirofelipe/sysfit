import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, LockKeyhole } from 'lucide-react';
import { ItemArt } from '../../components/HunterKit';
import { useDemoSkills } from '../../lib/demoHunter';
import { SKILL_CAPACITY } from '../../lib/mechanicalSkills';
import { readProgression } from '../../services/sessionPersistence';
import { RatingsOverview } from '../arena/RatingsOverview';
import type { Journal } from '../../services/arena';
import { useAssessment } from '../../services/hunterAssessment';
import { HunterPath } from './HunterPath';
import s from './HunterOverview.module.css';

function date(value:string) {
  return new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric'});
}

export function HunterStats(){
  const {data,error,request}=useAssessment();
  const [retrying,setRetrying]=useState(false);
  const latest=data?.history[0];
  const now=Date.parse(data?.serverTime??'');
  const active=data?.stage && Date.parse(data.stage.expires)>now;
  const locked=data?.next && Date.parse(data.next)>now;
  const ages=Object.values(data?.records??{}).map(r=>(now-Date.parse(r.finished))/86400000);
  const expired=data?.records?ages.some(d=>d>=60):latest && now-Date.parse(latest.finished)>=60*86400000;
  const action=active?'Resume':locked?'View results':latest?'Reassess':'Calibrate';
  const status=active?'Assessment in progress':locked?'Reassess on '+date(data.next!):
    expired?'Reassessment required':ages.some(d=>d>=30)?'Outdated stats':
    data?.records && ages.length<5?'Provisional stats':latest?'Assessed '+date(latest.finished):'Provisional stats';
  if(data && !error)return <RatingsOverview data={data} profile={{status,action}}/>;
  return <section className={s.stats} aria-labelledby="hunter-stats">
    <h2 id="hunter-stats">Hunter stats</h2>
    {error && <button type="button" disabled={retrying} className={s.retry} onClick={async()=>{
      setRetrying(true);
      try{ await request(); } catch { /* Keep the retry available. */ }
      finally{setRetrying(false);}
    }}>{retrying?'Refreshing…':'Stats unavailable · Retry'}</button>}
    {!data && !error && <small role="status">Loading stats…</small>}
  </section>;
}

type LinksProps={stats?:Journal;error:string;reload:()=>void};

function SkillsShortcut(){
  const enabled=useDemoSkills();
  const art=<img className={s.art} src="/shop/sigil-void.webp" alt=""/>;
  if(!enabled)return <button type="button" className={s.skills} disabled>
    {art}<LockKeyhole aria-hidden size={16}/>
    <b>Skills</b>
    <small>In development</small>
  </button>;
  const {rank,equippedSkillIds}=readProgression();
  return <Link className={s.skills} to="/skills">
    {art}<ChevronRight aria-hidden size={18}/>
    <b>Skills</b>
    <small>{equippedSkillIds.length} / {SKILL_CAPACITY[rank]} equipped</small>
  </Link>;
}

export function ProfileLinks({stats,error,reload}:LinksProps){
  const kit=stats?.kit;
  const gear=kit?.find(p=>p.slot==='Armor')??kit?.[0];
  const trophies=stats?.collection?.earned.length;
  return <nav className={s.links} aria-label="Hunter details">
    <Link className={s.gear} to="/profile/gear" aria-label={kit?.length?'Equipment '+kit.map(item=>item.label).join(', '):undefined}>
      <span className={s.art}><ItemArt piece={gear??{art:12}}/></span>
      <ChevronRight aria-hidden size={18}/>
      <b>Equipment</b>
      <small>{kit?.length?kit.length+' equipped':'Gear & companions'}</small>
    </Link>
    <SkillsShortcut/>
    <Link className={s.achievements} to="/profile/achievements">
      <img className={s.art} src="/arena/icon-0.webp" alt=""/>
      <ChevronRight aria-hidden size={18}/>
      <b>Achievements</b>
      <small>Hunter Journey{trophies!=null?' · '+trophies+(trophies===1?' trophy':' trophies'):''}</small>
      <HunterPath mode="preview"/>
    </Link>
    {error && <button className={s.retry} onClick={reload}>Gear and trophies unavailable · Retry</button>}
  </nav>;
}
