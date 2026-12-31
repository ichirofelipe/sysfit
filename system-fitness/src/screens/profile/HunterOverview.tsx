import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BicepsFlexed, ChevronRight, Footprints, HeartPulse, ScanLine, Shield, Zap } from 'lucide-react';
import { ItemArt } from '../../components/HunterKit';
import type { Journal } from '../../services/arena';
import { effectiveRating, useAssessment } from '../../services/hunterAssessment';
import { ratingPercent } from '../../lib/starterStats';
import { HunterPath } from './HunterPath';
import s from './HunterOverview.module.css';

const stats = [
  ['strength', 'Strength', BicepsFlexed, '#ff8978'],
  ['speed', 'Speed', Zap, '#ffd26d'],
  ['stamina', 'Stamina', HeartPulse, '#43e7bc'],
  ['agility', 'Agility', Footprints, '#62cdff'],
  ['endurance', 'Endurance', Shield, '#889eff'],
] as const;

function date(value:string) {
  return new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric'});
}

export function ArenaActivity(){
  const {data}=useAssessment();
  if(!data || !Number.isFinite(data.discipline))return null;
  // The existing server score caps at 20 days, even if all 30 were active.
  const days=data.discipline/5;
  return <details className={s.activity}>
    <summary>Arena activity <b>{days}{days===20?'+':''} {days===1?'day':'days'} · Last 30 days</b></summary>
    <p>Each day you clear a camera trial counts once. After 20 days you reach the maximum activity bonus. Your last assessment saves this bonus for all-time and by-rank standings. It doesn’t affect rank exams.</p>
  </details>;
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
    expired?'Reassessment required':ages.some(d=>d>=30)?'Outdated ratings':
    data?.records && ages.length<5?'Provisional · '+ages.length+'/5 measured':latest?'Assessed '+date(latest.finished):'Provisional stats';
  return <section className={s.stats} aria-labelledby="hunter-stats">
    <header>
      <div><h2 id="hunter-stats">Hunter stats</h2>
        {data && <small>{status}{data.ratingCap && ' · Max '+data.ratingCap}</small>}
      </div>
      {data && <Link to="/recalibration?from=profile"><ScanLine size={16}/>{action}</Link>}
    </header>
    {error && <button type="button" disabled={retrying} className={s.retry} onClick={async()=>{
      setRetrying(true);
      try{ await request(); } catch { /* Keep the retry available. */ }
      finally{setRetrying(false);}
    }}>{retrying?'Refreshing…':'Stats unavailable · Retry'}</button>}
    {!data && !error && <small role="status">Loading stats…</small>}
    {(data || !error) && <dl aria-busy={!data}>
      {stats.map(([key,label,Icon,color])=>{
        const score=data?effectiveRating(data,key):null;
        return <div key={key} style={{'--accent':color} as CSSProperties}>
          <dt><Icon size={16} aria-hidden/>{label}</dt>
          <dd>{score??'—'}<span aria-hidden>{score!=null && <i style={{width:ratingPercent(score,data?.ratingCap??100)+'%'}}/>}</span></dd>
        </div>;
      })}
    </dl>}
  </section>;
}

type LinksProps={stats?:Journal;equipped:number;capacity:number;error:string;reload:()=>void};

export function ProfileLinks({stats,equipped,capacity,error,reload}:LinksProps){
  const kit=stats?.kit;
  const gear=kit?.find(p=>p.slot==='Armor')??kit?.[0];
  const trophies=stats?.collection?.earned.length;
  return <nav className={s.links} aria-label="Hunter details">
    <Link className={s.gear} to="/profile/gear" aria-label={kit?.length?'My gear '+kit.map(item=>item.label).join(', '):undefined}>
      <span className={s.art}><ItemArt piece={gear??{art:12}}/></span>
      <ChevronRight aria-hidden size={18}/>
      <b>My gear</b>
      <small>{kit?.length?kit.length+' equipped':'Gear & companions'}</small>
    </Link>
    <Link className={s.skills} to="/skills">
      <img className={s.art} src="/shop/sigil-void.webp" alt=""/>
      <ChevronRight aria-hidden size={18}/>
      <b>Skills</b>
      <small>{equipped} / {capacity} equipped</small>
    </Link>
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
