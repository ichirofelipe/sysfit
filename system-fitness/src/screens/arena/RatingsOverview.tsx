import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Castle, Check, ChevronRight, ScanLine, Swords } from 'lucide-react';
import { statDisplay } from '../../components/statDisplay';
import { ratingPercent } from '../../lib/starterStats';
import { checkKeys, effectiveRating, type Assessment, type Attribute } from '../../services/hunterAssessment';
import s from './RatingsOverview.module.css';

type Rating = {key:Attribute; value:number; target:number; measured:boolean};

// Start at twelve o'clock, then follow the test order clockwise.
function point(index:number, radius:number) {
  const angle=2*Math.PI*index/checkKeys.length;
  return {x:86+Math.sin(angle)*radius,y:88-Math.cos(angle)*radius};
}

function RatingRadar({rows,rank,cap}:{rows:Rating[]; rank?:string; cap:number}){
  // Leave room to exceed the next rank while keeping both outlines on one scale.
  const highestTarget=Math.max(...rows.map(row=>row.target));
  const scale=Math.max(1,highestTarget,Math.min(cap,highestTarget*1.2),...rows.map(row=>row.value));
  const radius=59;
  const coordinates=(values:{x:number;y:number}[])=>values.map(({x,y})=>x+','+y).join(' ');
  const ring=(fraction:number)=>coordinates(rows.map((_,i)=>point(i,fraction*radius)));
  const scores=rows.map((row,i)=>point(i,radius*row.value/scale));
  const goals=rows.map((row,i)=>point(i,radius*row.target/scale));
  return <div className={s.radar} aria-hidden="true">
    <svg viewBox="0 0 172 164" className={s.plot} fill="none">
      <g stroke="#355478" strokeWidth="1">
        {[.25,.5,.75,1].map(level=><polygon key={level} points={ring(level)}/>)}
        {rows.map(({key},i)=>{
          const {x,y}=point(i,radius);
          return <line key={key} x1="86" y1="88" x2={x} y2={y}/>;
        })}
      </g>
      {rank && <polygon points={coordinates(goals)} className={s.goal}/>}
      <polygon points={coordinates(scores)} className={s.actual}/>
      {scores.map(({x,y},i)=><circle key={rows[i].key} cx={x} cy={y} r="2.5" fill="#b1f6ff"/>)}
      {rows.map(({key},i)=>{
        const {Icon,color,label}=statDisplay[key];
        const {x,y}=point(i,76);
        return <g key={key}>
          <title>{label}</title>
          <Icon x={x-10} y={y-10} size={20} color={color}/>
        </g>;
      })}
    </svg>
    {rank && <div className={s.legend}><span>You</span><span>{rank} goal</span></div>}
  </div>;
}

export function RatingsOverview({data,profile}:{data:Assessment;profile?:{status:string;action:string}}){
  const heading=useId();
  const {gate,records}=data;
  const cap=data.ratingCap??100;
  const rows=checkKeys.map(key=>({
    key,value:effectiveRating(data,key),measured:records?!!records[key]:data.history[0]?.scores[key]!=null,target:gate?.requirements[key]??cap,
  }));
  const total=rows.filter(row=>row.measured).length;
  return <section className={s.card} aria-labelledby={heading}>
    <header className={s.header}>
      <h2 id={heading}>{profile?'Hunter stats':total?'Current stats':'Starter stats'}</h2>
      <span>{total}/{rows.length} measured</span>
    </header>
    <div className={s.body}>
      <RatingRadar rows={rows} rank={gate?.target} cap={cap}/>
      <div className={s.scores}>
        {rows.map(({key,value,measured,target})=>{
          const {Icon,color,label}=statDisplay[key];
          const met=!!gate && measured && value>=target;
          const description=label+' '+value+(measured?'':' starter')+(gate?' · minimum ':' · maximum ')+target;
          return <Link key={key} className={s.stat} to={'/recalibration?test='+key}
            title={description} aria-label={description} data-met={met} data-starter={total>0 && !measured}>
            <Icon size={17} color={color} aria-hidden/>
            <span className={s.track}><i style={{backgroundColor:color,width:ratingPercent(value,target)+'%'}}/></span>
            <b>{met && <Check size={14} aria-hidden/>}{value}</b>
            <span className={s.target}>/ {target}</span>
          </Link>;
        })}
      </div>
    </div>
    {data.competitive===false && <p className={s.notice}>Refresh all unmeasured or expired stats to enter ranked duels and championships.</p>}
    {profile && <div className={s.status}>{profile.status}{data.ratingCap && ' · Max '+data.ratingCap}</div>}
    {(profile || !total || gate) && <footer className={s.actions}>
      {profile && <Link to="/recalibration?from=profile"><ScanLine aria-hidden/>{profile.action}</Link>}
      {!profile && !total && <Link to="/arena/dungeon" aria-label="Play Dungeon Gates with starter stats">
        <Castle aria-hidden/>Dungeon Gates<ChevronRight aria-hidden/>
      </Link>}
      {gate && <Link to="/arena?mode=rank" data-ready={gate.qualified}>
        <Swords aria-hidden/>{gate.target==='Monarch'?'Monarch':'Rank '+gate.target} exam
        {gate.qualified && !profile && <span> · Stats met</span>}<ChevronRight aria-hidden/>
      </Link>}
    </footer>}
  </section>;
}
