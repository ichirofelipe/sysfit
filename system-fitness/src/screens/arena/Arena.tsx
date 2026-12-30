import { Championships } from './Championships';
import { modes, type Game } from '../../services/multiplayer';
import {useAssessment} from '../../services/hunterAssessment';
import {HunterPath} from '../profile/HunterPath';
import { pinned, trophies } from '../../lib/trophies';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { exams,gate } from '../../lib/hunterArt';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Castle, ChevronLeft, Camera, Coins, Crown, Dumbbell, Swords, Trophy } from 'lucide-react';
import { ExercisePreview } from '../../components/ExercisePostureCard/ExercisePostureCard';
import { Hub } from '../../components/Hub/Hub';
import { getLocalMissionDayKey, getLocalMissionWeekKey, readActiveRestrictions, readPendingCalibration, readProgression } from '../../services/sessionPersistence';
import { survivalPattern, themes, weeklyTheme, rankRules, raidPhase, bossPhases, raidBoss, trialReward, practiceTrial, MOVES, getTrial, titleOf, type Mode, type Trial } from '../../lib/trials';
import { earlierAttempts, type Journal, restartDemo, loadStandings, savePreferences, type Standing } from '../../services/arena';
import { RankBadgeImg } from '../../components/RankBadgeImg/RankBadgeImg';
import type { Rank } from '../../domain/types';
import { mastery } from '../../lib/examProgress';
import { Benchmarks, ExamPreparation } from './ExamPreparation';
import { MovementLab } from './MovementLab';
import { DuelCard, Duels } from './Duels';
import { useRecord } from './useRecord';
import s from './Arena.module.css';

export function Targets({trial,results}: {trial:Trial;results?:number[]}) {
  return <div className={s.rows}>{trial.movements.map((move,i)=><div key={i} className={s.row}>
    {!results && <ExercisePreview name={MOVES[move].name} />}
    <span>{MOVES[move].name}<small>{MOVES[move].cue}</small></span>
    <b>{results && (results[i] ?? '–')+' / '}{trial.goals[i]} {MOVES[move].unit}</b>
  </div>)}</div>;
}

export function History({journal}:{journal?:Journal}) {
  if(!journal)return <section className={s.card}>Waiting for your record…</section>;
  return <AttemptList key={journal.recent[0]?.id??'none'} journal={journal}/>;
}

function Collection({stats}:{stats:Journal}) {
  return <>
    <h2>Weekly relics</h2>
    <div className={s.relics}>
      {themes.map(({name,icon},i)=>{
        const earned=stats.collectibles?.[i]??0;
        return <div key={name} data-owned={!!earned}><img src={'/arena/icon-'+icon+'.webp'} alt=""/>
          <b>{name}</b><small>{earned?'× '+earned:'Locked'}</small></div>;
      })}
    </div>
    {!!stats.seasonRecord?.podiums.length && <>
      <h2>Season Pass medals</h2>
      {stats.seasonRecord.podiums.map(p=><div className={s.row} key={p.month}>
        <img width={44} src={'/arena/icon-'+[0,11,2,6][p.place]+'.webp'} alt=""/>
        <span>{p.division} · {p.month}<small>{p.clears} pts</small></span><b>{['','Gold','Silver','Bronze'][p.place]}</b>
      </div>)}
    </>}
  </>;
}

function AttemptList({journal}:{journal:Journal}) {
  const [runs,setRuns]=useState(journal.recent.slice(0,8));
  const [more,setMore]=useState(journal.recent.length>8);
  const [state,setState]=useState<'idle'|'loading'|'error'>('idle');
  async function load(){
    if(state==='loading')return;
    setState('loading');
    try {
      const next=await earlierAttempts(runs[runs.length-1]);
      setRuns(list=>[...list,...next.slice(0,8)]);
      setMore(next.length>8);setState('idle');
    } catch {setState('error');}
  }
  return <section className={s.card}>
    <h2>Personal records</h2>
    <small>Movement mastery counts the distinct exam targets you’ve reached in a single set during trials or saved benchmarks.</small>
    <div className={s.rows}>{(Object.keys(MOVES) as (keyof typeof MOVES)[]).map(m=>{
      const best=journal.records?.[m]?.best??journal.best[m]??0;
      const {earned,total,next}=mastery(m,best);
      return <div key={m} className={s.row}>
        <span>{MOVES[m].name}<small>{earned} / {total} marks · {next?'Next '+next+' '+MOVES[m].unit:'All targets met'}</small></span>
        <b>{best||'–'} {MOVES[m].unit}</b>
      </div>;
    })}
      <div className={s.row}>Survival<b>{journal.survivalBest} stages</b></div>
      <div className={s.row}>Lifetime raid damage<b>{journal.raidDamage??0}</b></div>
    </div>
    <Link className={s.secondary} to="/arena?mode=practice">Open camera benchmarks</Link>
    <Collection stats={journal}/>
    <h2>Attempt history</h2>
    {!runs.length && <p>Finish your first camera trial to start your record.</p>}
    {runs.map(r=><details key={r.id}>
      <summary>{titleOf(r)} · {r.interrupted?'Interrupted':r.passed?'Cleared':'Incomplete'} · {getLocalMissionDayKey(new Date(r.finished_at!))}</summary>
      {r.mode==='weekly' && r.theme!=null && <strong>{themes[r.theme]?.name} · {r.passed?'Relic earned':'Weekly trial'}</strong>}
      {r.mode==='raid' && r.boss_phase!=null && <strong>{bossPhases[r.boss_phase]} · {r.passed?2:0} damage</strong>}
      <Targets trial={r} results={r.results}/>
    </details>)}
    {more && <button className={s.secondary} disabled={state==='loading'} onClick={()=>void load()}>
      {state==='error'?'Couldn’t load attempts. Retry':state==='loading'?'Loading…':'Older attempts'}
    </button>}
  </section>;
}

function Standings({publish,reload,stats}:{publish:boolean;reload:()=>void;stats:Journal}) {
  const [division,selectDivision]=useState(stats.seasonRecord?.division??'Open');
  const [board,setRows]=useState<Standing[]>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [rival,setRival]=useState<Standing>();
  useEffect(()=>{
    let live=true;
    void loadStandings().then(r=>{if(live)setRows(r.filter(player=>player.clears>0));},()=>{if(live)setError('Season results unavailable.');});
    return ()=>{live=false;};
  },[publish]);
  const rows=board?.filter(r=>(r.division??'Open')===division);
  const clans=new Map<string,number>();
  const weekly=rows?.filter(r=>r.weekly).sort((a,b)=>(b.weekly??0)-(a.weekly??0))[0];
  for (const r of rows ?? []) if (r.clan) clans.set(r.clan,(clans.get(r.clan)??0)+r.clears);
  const me=rows?.find(r=>r.me);
  const scores=[...new Set(rows?.map(r=>r.clears))];
  return <section className={s.card}>
    <div className={s.head}><h2>Season standings</h2><Crown color="#ffbe55"/></div>
    <p>Clear each trial before its reset and in the month it opens (UTC+8).</p>
    <p>Your first point sets your division. Open covers E–B, Elite covers A–S and Apex covers SS–Monarch.</p>
    <div className={s.tabs}>{['Open','Elite','Apex'].map(d=><button key={d} aria-pressed={division===d}
      onClick={()=>{selectDivision(d);setRival(undefined);}}>{d}</button>)}</div>
    <small>Top 100 places · Ties share a place. Earn gold, silver or bronze for a top-three finish at the monthly UTC+8 reset.</small>
    <button className={s.secondary} disabled={busy} onClick={async()=>{
      setBusy(true);
      try { await savePreferences({publish:!publish});setRival(undefined);reload(); }
      catch { setError('Sharing preference could not be saved.'); }
      finally {setBusy(false);}
    }}>{publish?'Hide my results':'Share my results'}</button>
    <small>{publish?'Sharing':'Opt in to share'} your name, checked rank, weekly and monthly points and clan. This setting also shows your name in Championships when Stealth is off.</small>
    <details className={s.fold}><summary>Season Pass winners · {division}</summary>
      {stats.seasonRecord?.champions.some(c=>c.division===division)
        ? stats.seasonRecord.champions.filter(c=>c.division===division).map((c,i)=><div className={s.row} key={i}>
          <Crown size={18}/><span>{c.name}<small>{c.month} · {c.titles??1} division {(c.titles??1)===1?'title':'titles'}</small></span><b>{c.clears} pts</b>
        </div>):<p>No published winners in this division yet.</p>}
    </details>
    {error && <p role="alert">{error}</p>}
    {rows?.length===0 && <p>No published results yet.</p>}
    {rows?.[0] && rows[0].place===1 && <div className={s.spotlight}>
      <img src="/arena/icon-2.webp" width="55" alt=""/>
      <div><span className={s.label}>Season spotlight</span><h2>{rows[0].name}</h2><small>{rows[0].clears} points this month</small></div>
    </div>}
    {weekly && <div className={s.row}><img src="/arena/icon-1.webp" width="40" alt=""/>
      <span>Weekly spotlight<small>{weekly.name}</small></span><b>{weekly.weekly} pts</b></div>}
    {rows?.map((r,i)=><div className={s.row} key={i}>
      {r.sigil && <img src={'/shop/'+r.sigil+'.webp'} width="32" alt=""/>}
      <span>#{r.place??scores.indexOf(r.clears)+1} {r.name}{r.me?' (you)':''}<small>{r.place===1?'Season leader · ':''}{r.rank?'Rank '+r.rank:'Challenger'} {r.clan}</small></span><b>{r.clears}</b>
      {!r.me && me && <button className={s.back} onClick={()=>setRival(r)}>Compare</button>}
    </div>)}
    {rival && me && <div className={s.tag}>You {me.clears} vs {rival.name} {rival.clears}</div>}
    {!!clans.size && <><h2>Clan challenge</h2><p>Reach 30 combined points among the top 100 this season.</p>
      {[...clans].sort((a,b)=>b[1]-a[1]).map(([name,n])=><div className={s.row} key={name}><img src={'/arena/icon-'+(rows?.find(r=>r.clan===name)?.emblem??4+name.charCodeAt(0)%8)+'.webp'} width="38" alt=""/>{name}<b>{n} / 30 {n>=30?'✓':''}</b></div>)}</>}
  </section>;
}

const categories=[
  {id:'training',name:'Training',icon:Dumbbell,events:[
    ['daily','Daily trial','Daily',0],
    ['weekly','Weekly trial','Weekly',4],
    ['practice','Practice grounds','D',3],
    ['survival','Survival','S',9],
  ]},
  {id:'versus',name:'Versus',icon:Swords,events:[['duel']]},
  {id:'dungeons',name:'Dungeons',icon:Castle,events:[
    ['raid','Boss raids','A',7],
    ['recall','Rune Recall','SS',8],
  ]},
  {id:'season',name:'Season',icon:Crown,events:[
    ['championship','Championships','SSS',2],
    ['season','Season Pass','C',14],
  ]},
] as const;
type Category=typeof categories[number];
const categoryPath=(category:Category)=>category.id==='training'?'/arena':'/arena?group='+category.id;

function ArenaModes({category,exam,today,stats,selected}:{category:Category;exam:Trial|null;today:string;stats?:Journal;selected:string|null}) {
  const target=(exam?.target??'Monarch') as Rank;
  const rule=rankRules[target];
  const status=!exam?'All exams cleared'
    :!stats?'View requirements'
    :stats.daily<rule.daily?'Daily trials · '+stats.daily+' / '+rule.daily
    :stats.weekly<rule.weekly?'Weekly trials · '+stats.weekly+' / '+rule.weekly
    :target==='Monarch' && !stats.collection?.banked?'Bank 9 Survival stages'
    :restrictedMoves(exam.movements,readActiveRestrictions()).length?'Review restrictions'
    :readPendingCalibration()?'Finish calibration':'Check eligibility · '+exam.goals.length+' stages';
  const cleared=(mode:Mode,period:string)=>stats?.latest.some(run=>run.mode===mode && run.period===period && run.passed);
  const captions={
    daily:cleared('daily',today)?'Cleared today':getTrial(target,'daily',today)!.goals.length+' stages',
    weekly:cleared('weekly',getLocalMissionWeekKey())?'Cleared this week':weeklyTheme(today).name,
    raid:'Clan co-op',survival:'Endless rounds',season:stats?stats.seasonPoints+' pts · Monthly rewards':'Monthly rewards',
    championship:'4 ranked events',practice:'Camera coaching',recall:'Up to 30 Gold',
  };
  return <nav className={s.events} data-group={category.id} aria-label="Arena modes">
    {category.id==='training' && <Link to="/arena?mode=rank" aria-current={selected==='rank'?'page':undefined} className={s.feature+' '+s.exam}
      style={{backgroundImage:'linear-gradient(95deg,#06152bf7,#0a1b3cbd 48%,#0811261c),url('+gate(target)+')'}}>
      <span><small>{exam?'Next promotion':'Highest rank'}</small><b>{exam?titleOf(exam):'Monarch achieved'}</b>{status} <ArrowRight size={14}/></span>
      <RankBadgeImg rankKey={target} size={76} glowIntensity={0.45}/>
    </Link>}
    {category.id==='dungeons' && <Link className={s.feature+' '+s.gates} to="/arena/dungeon">
      <span><small>Hunter arcade</small><b>Dungeon Gates</b>Timed boss battles <ArrowRight size={14}/></span>
      <img src="/gates/4.webp" alt=""/>
    </Link>}
    {category.id==='versus' && (Object.keys(modes) as Game[]).map((key,i)=><Link key={key} className={s.tile}
      to={'/arena/multiplayer?game='+key}
      style={{backgroundImage:'linear-gradient(115deg,#091628de,#14163933),linear-gradient(0deg,#081128f2,transparent),url('+gate(modes[key].art)+')'}}>
      <img src={'/arena/icon-'+[6,1,11][i]+'.webp'} width="34" height="34" alt=""/>
      <span>{modes[key].name}<small>{modes[key].caption}</small></span>
    </Link>)}
    {category.events.map(([key,label,scene,icon])=>key==='duel'?<DuelCard key={key} current={selected===key}/>:
      <Link className={s.tile} key={key} to={key==='recall'?'/arcade':'/arena?mode='+key}
        aria-current={selected===key?'page':undefined}
        style={{backgroundImage:'linear-gradient(105deg,#0c1c38e8 5%,#0a16327d 72%,#10294222),linear-gradient(0deg,#061125da,transparent 80%),url('+(key==='raid'?raidBoss(today,stats?.raid.damage).art:gate(scene))+')'}}>
        <img src={'/arena/icon-'+icon+'.webp'} width="34" height="34" alt=""/>
        <span>{label}<small>{captions[key]}</small></span>
      </Link>)}
  </nav>;
}

function PracticeGrounds() {
  return <section className={s.card}>
    <span className={s.label}>Private · On this device</span>
    <h2>Practice grounds</h2>
    <p>Pick a movement and calibrate your starting position. Practice with live feedback without changing your record.</p>
    {(['squat','push','plank'] as const).map(move=>{
      const drill=practiceTrial(move);
      if(restrictedMoves([move],readActiveRestrictions()).length)return <Link key={move} className={s.drill} to="/fatigue/injury">
        <img src={'/arena/pose-'+({squat:1,push:3,plank:5}[move])+'.webp'} alt=""/>
        <span>{MOVES[move].name}<small>Restricted · Review settings</small></span>
      </Link>;
      return <Link key={move} className={s.drill} to={'/exam/active?practice=camera&move='+move}>
        <img src={'/arena/pose-'+({squat:1,push:3,plank:5}[move])+'.webp'} alt=""/>
        <span>{MOVES[move].name}<small>{drill.goals[0]} {MOVES[move].unit}</small></span>
        <Camera size={20}/>
      </Link>;
    })}
  </section>;
}

function RaidProgress({raid,reload}:{raid:Journal['raid'];reload:()=>void}) {
  if(!raid.clan)return <p>Join a clan to challenge this week’s boss together.</p>;
  const phase=raidPhase(raid.damage);
  const won=raid.damage>=6 && raid.hunters>=2;
  return <div className={s.raid}>
    <div className={s.head}><b>{raid.clan}</b><button className={s.back} onClick={reload}>Refresh</button></div>
    <div className={s.meter}><div style={{width:Math.min(100,raid.damage/6*100)+'%'}}/></div>
    <div className={s.phases}>{bossPhases.map((name,i)=><span key={name} data-active={!won && phase===i}>{won || i<phase?'✓ ':i+1+' · '}{name}</span>)}</div>
    <strong>{won?'Boss defeated':Math.min(6,raid.damage)+' / 6 damage'} · {raid.hunters} hunters</strong>
    <p>Each phase adds 2 clan damage once. Your personal clear still counts if another hunter finishes first. Resets Monday at 00:00 UTC+8.</p>
    <small>Your contribution · {raid.mine} this week</small>
    {raid.damage>=6 && !won && <strong>A second hunter must land a hit to finish the raid.</strong>}
    {!!raid.log?.length && <details><summary>Your hits this week · {raid.log.length}</summary>
      {raid.log.map(hit=><div className={s.row} key={hit.date}><span>{hit.date}<small>{hit.phase!=null?bossPhases[hit.phase]:'Raid'}</small></span><b>+2</b></div>)}
    </details>}
    {won && <small>{raid.mine?'Victory added to your record.':'Clear the raid this week to join the victory record.'}</small>}
  </div>;
}

function SeasonPass({stats}:{stats:Journal}){
  const rewards=stats.collection;
  return <section className={s.card}>
    {rewards && <>
      <div className={s.head}><h2>Season {stats.season}</h2><span className={s.tag}>{stats.seasonPoints} pts</span></div>
      <p>Unlock these titles and frames automatically as you earn points.</p>
      <div className={s.meter}><div style={{width:Math.min(100,stats.seasonPoints/12*100)+'%'}}/></div>
      <div className={s.relics}>{pinned(['season-4','season-8','season-12']).map((t,i)=>{
        const earned=stats.seasonPoints>=4*(i+1);
        return <div data-owned={earned} key={t.id}><img src={t.image} alt=""/>
          <b>{t.title}</b><small>{earned?'Earned':4*(i+1)+' pts'}</small></div>;
      })}</div>
      <p>Prestige · {rewards.prestige} seasons at 12+ points. Earn Eternal at three.</p>
      <div className={s.row}>Opening sprint<b>{rewards.sprintOpen?'Live':rewards.sprint>=3?'Completed':'Closed'} · {Math.min(3,rewards.sprint)}/3</b></div>
      <small>Clear three daily trials on days 1–7 of the month, UTC+8.</small>
      <Link className={s.action} to="/arena?mode=daily">View daily trial<ArrowRight/></Link>
      <Link className={s.secondary} to="/profile/achievements?view=trophies">Equip rewards</Link>
      {!!rewards.history.length && <details className={s.fold}><summary>My past seasons</summary>
        {rewards.history.map(h=><div className={s.row} key={h.season}>{h.season} · {h.division}<b>{h.clears} pts</b></div>)}
      </details>}
    </>}
    <details className={s.fold}><summary>Personal crest · {Math.min(8,stats.seasonClears)} / 8</summary>
    <div className={s.spotlight}>
      <img src="/arena/icon-11.webp" width="68" alt=""/>
      <div><span className={s.label}>Season {stats.season}</span><h2>{stats.seasonClears>=8?'Crest earned':'Season crest'}</h2></div>
    </div>
    <div className={s.meter}><div style={{width:Math.min(100,stats.seasonClears/8*100)+'%'}}/></div>
    <span className={s.tag}>{stats.seasonRecord?.division?stats.seasonRecord.division+' division':'Score a Season Pass point to enter a division'}</span>
    <p>{stats.seasonClears} clears this month. All scored modes count toward your personal crest. Earn it with eight clears before the monthly reset, even with sharing off.</p></details>
  </section>;
}

export function StagePlan({trial}:{trial:Trial}) {
  if(trial.goals.length<=3)return <div className={s.goals}>
    {trial.movements.map((move,i)=><div key={i}>
      <b>{trial.goals[i]} <small>{MOVES[move].unit}</small></b>
      <span>{MOVES[move].name}</span>
    </div>)}
  </div>;
  if(trial.mode==='survival')return <div className={s.rounds}>
    {trial.goals.flatMap((n,i)=>{
      const move=trial.movements[i];
      return [...(i%3===0?[<span key={'r'+i}>R{1+i/3}</span>]:[]),<b key={i}>
        {n}{move==='plank'?'s':''}<small>{move==='squat'?'Squats':move==='push'?'Push-ups':'Plank'}</small></b>];
    })}
  </div>;
  if(trial.target==='Monarch')return <div className={s.rounds}>
    <small>Round</small><small>Squats</small><small>Push-ups</small><small>Plank</small>
    {trial.goals.flatMap((n,i)=>[...(i%3===0?[<span key={'r'+i}>{String(1+i/3).padStart(2,'0')}</span>]:[]),<b key={i}>{n}{i%3===2?'s':''}</b>])}
  </div>;
  return <div className={s.rows}>{trial.movements.map((m,i)=><div className={s.row} key={i}>
    <span>{i+1} · {MOVES[m].name}</span><b>{trial.goals[i]} {MOVES[m].unit}</b>
  </div>)}</div>;
}

export function Arena() {
  const [params]=useSearchParams();
  const selected=params.get('mode');
  const assessment=useAssessment();
  const eligible=assessment.data?.gate?.qualified;
  useLayoutEffect(()=>{
    (document.scrollingElement ?? document.documentElement).scrollTop=0;
  },[selected]);
  const detail=selected==='rank'?categories[0]:categories.find(group=>group.events.some(([key])=>key!=='recall' && key===selected));
  const picker=!detail;
  const category=detail??categories.find(group=>group.id===params.get('group'))??categories[0];
  const showRankedReminder=assessment.data?.competitive===false && (
    selected==='duel' || selected==='championship' || (picker && (category.id==='versus' || category.id==='season'))
  );
  const mode:Mode=selected==='raid'||selected==='survival'||selected==='daily'||selected==='weekly'?selected:'rank';
  const {rank}=readProgression();
  const {record,error,reload,today}=useRecord();
  const stats=record?.stats;
  const exam=getTrial(rank,'rank',today);
  const trial=mode==='rank'?exam:getTrial(rank,mode,today,stats?.raid.damage);
  const previous=record?.runs.find(r=>r.mode===mode && r.target===trial?.target &&
    (mode!=='daily' || r.period===today || (r.movements.join()===trial?.movements.join() && r.goals.join()===trial.goals.join())));
  const cleared=mode!=='rank' && previous?.passed && previous.period===(mode==='weekly'?getLocalMissionWeekKey():today);
  const limited=restrictedMoves(trial?.movements??[],readActiveRestrictions());
  const boss=raidBoss(today,stats?.raid.damage);
  const phase=raidPhase(stats?.raid.damage??0);
  const raidTrophy=trophies.find(t=>t.id===boss.trophy)!;
  const rule=mode==='rank' && trial?rankRules[trial.target]:undefined;
  const dailyLock=rule && (stats?.daily??0)<rule.daily;
  const weeklyLock=rule && (stats?.weekly??0)<rule.weekly;
  const needsSurvival=trial?.target==='Monarch' && !stats?.collection?.banked;
  const locked=dailyLock || weeklyLock || needsSurvival;
  const theme=weeklyTheme(today);
  const raidLocked=mode==='raid' && !stats?.raid.clan;
  const name=mode==='raid'?boss.name:trial?titleOf(trial):'';
  const banner=mode==='raid'?boss.art:gate(trial?.target??'');
  const labels={rank:exams[trial?.target??''],weekly:theme.name,daily:'Daily combination',raid:'Clan boss · Weekly',survival:'Survival · Endless rounds'};
  return <Hub>
    <div className={s.layout} data-picker={picker}>
      <div className={s.stack}>
        <div className={s.head}>
          {picker?<h1>Arena</h1>:<Link className={s.back} to={categoryPath(category)}><ChevronLeft/>{category.name}</Link>}
          <Link className={s.back} to="/profile?tab=record"><Trophy/>My record</Link>
        </div>
        {picker && <nav className={s.categories} aria-label="Arena categories">
          {categories.map(group=><Link key={group.id} replace to={categoryPath(group)}
            aria-current={category===group?'page':undefined}>
            <group.icon size={19} aria-hidden/>{group.name}
          </Link>)}
        </nav>}
        {error && <button className={s.secondary} onClick={reload}>{error} Retry</button>}
        {record?.legacy && <p className={s.danger}>{restartDemo}</p>}
        {showRankedReminder &&
          <Link to="/recalibration" className={s.secondary}>Refresh ratings for ranked duels and championships <ArrowRight/></Link>}
        {!picker && <>
        {selected==='practice'?<><PracticeGrounds/><MovementLab/>{stats && <Benchmarks stats={stats}/>}</>:selected==='duel'?<Duels/>:selected==='championship'?<Championships/>:selected==='season'?<>
          <h1>Season Pass</h1>
          <p>Clear Daily and Weekly Trials on camera for one point each. Collect crests and unlock permanent rewards this month.</p>
          <HunterPath mode="season"/>
          {stats?<><SeasonPass stats={stats}/><Standings stats={stats} publish={record!.publish} reload={reload}/></>:!error && !record?.legacy && <p>Loading results…</p>}
        </>:trial?<section className={s.trial} key={mode}>
          <div className={s.portal} style={{backgroundImage:'linear-gradient(90deg,#050d20ed,#0b183885 52%,#06102420),url('+banner+')'}}>
            <span className={s.label}>{labels[mode]}</span>
            <h2>{name}</h2>
            {mode==='raid'?<span className={s.prize}>Phase {phase+1} / 3 · {bossPhases[phase]}</span>:
              <span className={s.prize}><Coins size={16}/>{cleared?'Reward claimed':trialReward(trial)}</span>}
            {mode==='rank' && <RankBadgeImg rankKey={trial.target as Rank} size={86}/>}
          </div>
          <div className={s.brief}>
            {mode==='survival' && <div><strong>{survivalPattern(today).name} · Today’s pattern</strong>
              <p>{survivalPattern(today).detail}</p><small>Earn trophies at 9, 12 and 18 cleared stages.</small></div>}
            {mode==='raid' && stats && <RaidProgress raid={stats.raid} reload={reload}/>}
            {mode==='weekly' && <div className={s.spotlight}>
              <img src={'/arena/icon-'+theme.icon+'.webp'} width="54" alt=""/>
              <div><span className={s.label}>Weekly collectible</span><h2>{theme.name}</h2>
              <small>{cleared?'Claimed this week':'Clear every stage to collect'} · Owned × {stats?.collectibles?.[themes.indexOf(theme)]??0}</small></div>
            </div>}
            {locked?<details><summary>Exam plan · {trial.goals.length} stages</summary><StagePlan trial={trial}/></details>:<StagePlan trial={trial}/>}
            {mode==='daily' && <div className={s.row}>Best on this combination<b>{stats?.dailyBest??0} / {trial.goals.length} stages</b></div>}
            {mode==='survival'?<p>Bank 50 Gold and one Token after nine stages. Then choose whether to continue each round for a personal record. Targets rise up to 35 squats, 30 push-ups and 75 seconds. Best so far · {stats?.survivalBest??0} stages.</p>:
              rule?<><p>{rule.brief}</p>
                <Link className={s.row} to="/recalibration">Hunter Assessment<b>{eligible?'Passed':assessment.error?'Unavailable':'Review targets'}</b></Link>
                {rule.daily>0 && <div className={s.row}>Daily trials<b>{Math.min(stats?.daily??0,rule.daily)} / {rule.daily} days</b></div>}
                {rule.weekly>0 && <div className={s.row}>Weekly trials<b>{Math.min(stats?.weekly??0,rule.weekly)} / {rule.weekly} weeks</b></div>}
                {trial.target==='Monarch' && <Link className={s.secondary} to="/arena?mode=survival">Survival · {needsSurvival?'Bank 9 stages':'Qualified'}</Link>}
                {locked && <small>Complete the qualifying trials on separate resets. Private practice is always available.</small>}</>:
              mode==='raid'?<p><strong>{boss.ability}</strong> · {boss.detail}</p>:
              <p>Clear on camera for one reward per {mode==='weekly'?'week':'day'}.</p>}
            {mode==='weekly' && getLocalMissionWeekKey().slice(0,7)!==today.slice(0,7) &&
              <small>This trial opened last month. It still earns Gold and a relic. Season Pass scoring resumes next Monday for weekly trials.</small>}
            {limited.length>0?<><p className={s.danger}>Paused by your movement restrictions · {limited.map(m=>MOVES[m].name).join(', ')}</p>
              <Link className={s.secondary} to="/fatigue/injury">Review movement restrictions</Link>
              <Link className={s.back} to="/arena?mode=practice">Browse practice drills</Link>
            </>:readPendingCalibration()?<Link className={s.action} to="/recalibration">Finish calibration</Link>:<>
              {!stats?<button className={s.action} disabled>{error||record?.legacy?'Camera trial unavailable':'Checking progress…'}</button>:
                rule && !eligible?<Link className={s.action} to="/recalibration">Review Hunter Assessment<ArrowRight/></Link>:
                locked && (dailyLock || weeklyLock)?<Link className={s.action} to={'/arena?mode='+(dailyLock?'daily':'weekly')}>View {dailyLock?'daily':'weekly'} trial<ArrowRight/></Link>:
                needsSurvival?<Link className={s.action} to="/arena?mode=survival">View Survival<ArrowRight/></Link>:
                raidLocked?<Link className={s.action} to={rank==='E'?'/arena?mode=rank':'/social/clans'}>{rank==='E'?'Earn Rank D to join a clan':'Find a clan'}<ArrowRight/></Link>:
                cleared?<strong>Challenge cleared</strong>:<Link className={s.action} to={'/exam/active?mode='+mode}><Camera/>Camera trial<ArrowRight/></Link>}
              <Link className={s.secondary} to={'/exam/active?mode='+mode+'&practice=1'}><Swords/>Practice without camera</Link>
            </>}
            {mode==='raid' && <div className={s.payouts}>
              <div>
                <Coins size={22} aria-hidden/>
                <div><span>{cleared?'Claimed today':'Daily · Your camera clear'}</span>
                  <b>{trialReward(trial)}</b>
                  <small>Clear all {trial.goals.length} stages for 2 personal damage. You earn Iron even if the boss survives.</small>
                </div>
              </div>
              <div>
                <img src={raidTrophy.image} alt=""/>
                <div><span>Weekly · Clan victory</span>
                  <b>{raidTrophy.title} trophy</b>
                  <small>Contribute a clear to a win with 2+ hunters across all 3 phases. Each winning week counts once toward Warden gear.</small>
                </div>
              </div>
              <Link to="/store/forge?tab=craft">View Warden gear requirements <ArrowRight size={15}/></Link>
            </div>}
            <details><summary>Rules &amp; movement guide</summary>
              <p>Follow three hand prompts before the countdown. You have four minutes per stage, with 45 seconds between stages. Stand side-on for the hand check. Use a front or side view for the exercises. Stop if you feel pain or dizziness.</p>
              <Targets trial={trial}/>
              <p>Camera checks assess motion only. Practice is private and earns no promotions or Gold.</p>
            </details>
          </div>
        </section>:<section className={s.card}><h2>Monarch achieved</h2><p>All rank exams cleared. Take on the rotating challenges.</p></section>}
        {selected==='rank' && trial && stats && <ExamPreparation trial={trial} stats={stats}/>}
        {previous && selected===mode && <details className={s.fold}><summary>Last matching attempt · {previous.passed?'Cleared':'Incomplete'}</summary>
          <Targets trial={previous} results={previous.results}/></details>}
        </>}
      </div>
      <aside className={s.stack}>
        <ArenaModes category={category} exam={exam} today={today} stats={stats} selected={selected}/>
        {category.id==='training' && <Link className={s.secondary} to="/recalibration"><Camera/>Hunter Assessment · {assessment.data?.history.length?'Review stats':'Set stats'}</Link>}
      </aside>
    </div>
  </Hub>;
}
