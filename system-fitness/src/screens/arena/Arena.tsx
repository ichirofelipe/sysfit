import { Championships } from './Championships';
import { modes, type Game } from '../../services/multiplayer';
import {useAssessment} from '../../services/hunterAssessment';
import {HunterPath} from '../profile/HunterPath';
import {TokenIcon} from '../../components/HunterTokens';
import { pinned, trophies } from '../../lib/trophies';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { exams,gate } from '../../lib/hunterArt';
import { computeSocialUnlocks } from '../../lib/formulas';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Castle, ChevronLeft, Camera, Coins, Crown, Dumbbell, LockKeyhole, Swords, Trophy } from 'lucide-react';
import { ExercisePreview } from '../../components/ExercisePostureCard/ExercisePostureCard';
import { Hub } from '../../components/Hub/Hub';
import { GuideButton } from './GuideButton';
import { getLocalMissionWeekKey, readActiveRestrictions, readPendingCalibration, readProgression } from '../../services/sessionPersistence';
import { survivalPattern, themes, weeklyTheme, rankRules, raidPhase, bossPhases, raidBoss, trialReward, promotionGold, TRIAL_COINS, MOVES, getTrial, titleOf, type Mode, type Trial } from '../../lib/trials';
import { type Journal, restartDemo, loadStandings, savePreferences, type Standing } from '../../services/arena';
import { RankBadgeImg } from '../../components/RankBadgeImg/RankBadgeImg';
import type { Rank } from '../../domain/types';
import { ExamPreparation } from './ExamPreparation';
import { PracticeGrounds } from './PracticeGrounds';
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
    <div className={s.head}><h2>Season standings</h2>
      {computeSocialUnlocks(readProgression().rank).canAccessLeaderboard?
        <Link className={s.back} to="/social/leaderboard"><Trophy size={16}/>Hunter rankings</Link>:
        <Crown color="#ffbe55"/>}
    </div>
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
  {id:'training',name:'Trials',icon:Dumbbell,events:[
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

function GoldAvailable({amount}:{amount?:number}){
  if(!amount)return null;
  const label=amount+' Gold available';
  return <span className={s.goldLeft} role="img" aria-label={label} title={label}><Coins size={15} aria-hidden/></span>;
}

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
  const rewards:Record<string,number|undefined>=stats?{
    daily:!cleared('daily',today)?TRIAL_COINS.daily:0,
    weekly:!cleared('weekly',getLocalMissionWeekKey())?TRIAL_COINS.weekly:0,
    survival:!cleared('survival',today)?TRIAL_COINS.survival:0,
    raid:stats.raid.clan && !cleared('raid',today)?TRIAL_COINS.raid:0,
    recall:stats.goldLeft?.recall,
  }:{};
  const captions={
    daily:cleared('daily',today)?'Cleared today':getTrial(target,'daily',today)!.goals.length+' stages',
    weekly:cleared('weekly',getLocalMissionWeekKey())?'Cleared this week':weeklyTheme(today).name,
    raid:cleared('raid',today)?'Cleared today':'Clan co-op',survival:cleared('survival',today)?'Cleared today':'Endless rounds',season:stats?stats.seasonPoints+' pts · Monthly rewards':'Monthly rewards',
    championship:'4 ranked events',practice:'Camera coaching',recall:rewards.recall===0?'Gold earned today':rewards.recall?rewards.recall+' Gold left':'Up to 30 Gold',
  };
  return <nav className={s.events} data-group={category.id} aria-label="Arena modes">
    {category.id==='training' && selected!=='rank' && <Link to="/arena?mode=rank" className={s.feature+' '+s.exam}>
      <img className={s.scene} src={gate(target)} alt=""/>
      <span><small>{exam?'Next promotion':'Highest rank'}</small><b>{exam?titleOf(exam):'Monarch achieved'}</b>{status} <ArrowRight size={14}/></span>
      <RankBadgeImg rankKey={target} size={76} glowIntensity={0.45}/>
      {stats && exam && <GoldAvailable amount={promotionGold[exam.target]}/>}
    </Link>}
    {category.id==='dungeons' && <Link className={s.feature+' '+s.gates} to="/arena/dungeon">
      <img className={s.scene} src={gate('B')} alt=""/>
      <span><small>Hunter arcade</small><b>Dungeon Gates</b>Timed boss battles <ArrowRight size={14}/></span>
      <img className={s.boss} src="/gates/4.webp" alt=""/>
      <GoldAvailable amount={stats?.goldLeft?.gates}/>
    </Link>}
    {category.id==='versus' && (Object.keys(modes) as Game[]).map((key,i)=><Link key={key} className={s.tile}
      data-mode={key} to={'/arena/multiplayer?game='+key}>
      <img className={s.scene} src={gate(modes[key].art)} alt=""/>
      <img className={s.emblem} src={'/arena/icon-'+[6,1,11][i]+'.webp'} width="34" height="34" alt=""/>
      <span>{modes[key].name}<small>{modes[key].caption}</small></span>
    </Link>)}
    {category.events.map(([key,label,scene,icon])=>key==='duel'?<DuelCard key={key} current={selected===key}/>:
      <Link className={s.tile} key={key} data-mode={key} to={key==='recall'?'/arcade':'/arena?mode='+key}
        aria-current={selected===key?'page':undefined}>
        <img className={s.scene} src={key==='raid'?raidBoss(today,stats?.raid.damage).art:gate(scene)} alt=""/>
        <img className={s.emblem} src={'/arena/icon-'+icon+'.webp'} width="34" height="34" alt=""/>
        <GoldAvailable amount={rewards[key]}/>
        <span>{label}<small>{captions[key]}</small></span>
      </Link>)}
  </nav>;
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
  if(trial.mode==='rank')return <div className={s.rounds}>
    <small>Round</small><small>Squats</small><small>Push-ups</small><small>Plank</small>
    {trial.goals.flatMap((n,i)=>[...(i%3===0?[<span key={'r'+i}>{String(1+i/3).padStart(2,'0')}</span>]:[]),<b key={i}>{n}{i%3===2?'s':''}</b>])}
  </div>;
  return <div className={s.rows}>{trial.movements.map((m,i)=><div className={s.row} key={i}>
    <span>{i+1} · {MOVES[m].name}</span><b>{trial.goals[i]} {MOVES[m].unit}</b>
  </div>)}</div>;
}

function RankExamEntry({trial,stats,assessment,unavailable,blocker}:{
  trial:Trial;stats?:Journal;assessment:ReturnType<typeof useAssessment>;unavailable:boolean;blocker:ReactNode;
}){
  const rule=rankRules[trial.target];
  const gate=assessment.data?.gate;
  const label='Take '+titleOf(trial);
  const pending=!stats || !assessment.data;
  const failed=unavailable || assessment.error || (assessment.data && gate?.target!==trial.target);
  const daily=stats && stats.daily<rule.daily;
  const weekly=stats && stats.weekly<rule.weekly;
  const survival=trial.target==='Monarch' && !stats?.collection?.banked;
  if(!blocker && !failed && !pending && gate?.qualified && !daily && !weekly && !survival)return <>
    <Link className={s.action} to="/exam/active?mode=rank"><Camera/>{label}<ArrowRight/></Link>
    <p>Hold each starting pose for 3 seconds on camera to begin.</p>
  </>;
  return <>
    <button className={s.action} disabled aria-describedby="exam-requirements"><LockKeyhole/>{label}</button>
    <div id="exam-requirements" className={s.rows} role="status">
      {blocker ?? (failed?<p>Couldn’t verify exam eligibility. Reload the page to try again.</p>:
        pending?<p>Checking exam requirements…</p>:<>
          <span className={s.label}>To unlock this exam</span>
          {!gate?.qualified && <Link className={s.row} to="/recalibration">
            <span>Meet all five stat targets<small>Measure each stat within 60 days.</small></span><b>View stats</b><ArrowRight size={16}/>
          </Link>}
          {daily && <Link className={s.row} to="/arena?mode=daily">Daily trials<b>{stats.daily} / {rule.daily} {rule.daily===1?'day':'days'}</b><ArrowRight size={16}/></Link>}
          {weekly && <Link className={s.row} to="/arena?mode=weekly">Weekly trials<b>{stats.weekly} / {rule.weekly} {rule.weekly===1?'week':'weeks'}</b><ArrowRight size={16}/></Link>}
          {survival && <Link className={s.row} to="/arena?mode=survival">Survival<b>Bank 9 stages</b><ArrowRight size={16}/></Link>}
        </>)}
    </div>
  </>;
}

function RankExams({next}:{next?:string}){
  return <GuideButton title="All rank exams" bodyClassName={s.examGuide}>
    <table className={s.exams} aria-label="Rank exam requirements">
      <thead><tr><th>Rank</th><th>Squats</th><th>Push-ups</th><th>Plank</th></tr></thead>
      {Object.entries(rankRules).map(([rank,r])=><tbody key={rank} data-next={next===rank}>
        {r.goals.map((goal,i)=>i%3===0 && <tr key={i}>
          {i===0 && <th rowSpan={r.goals.length/3} scope="rowgroup">{rank}{next===rank && <small>Next</small>}</th>}
          <td>{goal}</td><td>{r.goals[i+1]}</td><td>{r.goals[i+2]}s</td>
        </tr>)}
        <tr><td colSpan={4}>
          <span>STR, STA, END <b>{r.physical}</b></span><span>SPD, AGI <b>{r.quick}</b></span>
          {(r.daily>0 || r.weekly>0) && <small>{[
            r.daily && r.daily+' daily',r.weekly && r.weekly+' weekly',rank==='Monarch' && '9 Survival stages'
          ].filter(Boolean).join(' · ')}</small>}
        </td></tr>
      </tbody>)}
    </table>
    <p>Complete each row from left to right. Rest 45 seconds between stages, then hold the next starting pose for 3 seconds.</p>
    <p>Each listed stat must meet its minimum. Measure all five within 60 days. Daily and weekly clears count on separate resets.</p>
  </GuideButton>;
}

export function Arena() {
  const [params]=useSearchParams();
  const selected=params.get('mode');
  const assessment=useAssessment();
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
  const blocker=limited.length>0?<><p className={s.danger}>Paused by your movement restrictions · {limited.map(m=>MOVES[m].name).join(', ')}</p>
    <Link className={s.secondary} to="/fatigue/injury">Review movement restrictions</Link>
    <Link className={s.back} to="/arena?mode=practice">Browse practice drills</Link>
  </>:readPendingCalibration()?<Link className={mode==='rank'?s.row:s.action} to="/recalibration">Finish calibration<ArrowRight size={16}/></Link>:null;
  const boss=raidBoss(today,stats?.raid.damage);
  const phase=raidPhase(stats?.raid.damage??0);
  const raidTrophy=trophies.find(t=>t.id===boss.trophy)!;
  const theme=weeklyTheme(today);
  const raidLocked=mode==='raid' && !stats?.raid.clan;
  const name=mode==='raid'?boss.name:trial?titleOf(trial):'';
  const banner=mode==='raid'?boss.art:gate(trial?.target??'');
  const labels={rank:exams[trial?.target??''],weekly:theme.name,daily:'Daily combination',raid:'Clan boss · Weekly',survival:'Survival · Endless rounds'};
  return <Hub>
    <div className={s.layout} data-picker={picker}>
      <div className={s.stack}>
        <div className={s.head}>
          {picker?<h1>Arena</h1>:<Link className={s.back} to={categoryPath(category)} aria-label={category.id==='training'?'Back to Arena':undefined}><ChevronLeft/>{category.id==='training'?'Arena':category.name}</Link>}
          {selected==='rank' && <div className={s.shortcuts}><RankExams next={trial?.target}/></div>}
        </div>
        {picker && <nav className={s.categories} aria-label="Arena categories">
          {categories.map(group=><Link key={group.id} data-group={group.id} replace to={categoryPath(group)}
            aria-current={category===group?'page':undefined}>
            <group.icon size={19} aria-hidden/>{group.name}
          </Link>)}
        </nav>}
        {error && <button className={s.secondary} onClick={reload}>{error} Retry</button>}
        {record?.legacy && <p className={s.danger}>{restartDemo}</p>}
        {showRankedReminder &&
          <Link to="/recalibration" className={s.secondary}>Refresh ratings for ranked duels and championships <ArrowRight/></Link>}
        {!picker && <>
        {selected==='practice'?<><PracticeGrounds stats={stats}/><MovementLab/></>:selected==='duel'?<Duels/>:selected==='championship'?<Championships/>:selected==='season'?<>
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
            <StagePlan trial={trial}/>
            {mode==='daily' && <div className={s.row}>Best on this combination<b>{stats?.dailyBest??0} / {trial.goals.length} stages</b></div>}
            {mode==='survival'?<p>Bank 50 Gold after nine stages. Then choose whether to continue each round for a personal record. Targets rise up to 35 squats, 30 push-ups and 75 seconds. Best so far · {stats?.survivalBest??0} stages.</p>:
              mode==='raid'?<p><strong>{boss.ability}</strong> · {boss.detail}</p>:
              mode!=='rank' && <p>Clear on camera for one reward per {mode==='weekly'?'week':'day'}.</p>}
            {mode==='weekly' && getLocalMissionWeekKey().slice(0,7)!==today.slice(0,7) &&
              <small>This trial opened last month. It still earns Gold and a relic. Season Pass scoring resumes next Monday for weekly trials.</small>}
            {mode==='rank'?<RankExamEntry trial={trial} stats={stats} assessment={assessment} unavailable={!!error || !!record?.legacy} blocker={blocker}/>:
              blocker ?? <>
              {!stats?<button className={s.action} disabled>{error||record?.legacy?'Camera trial unavailable':'Checking progress…'}</button>:
                raidLocked?<Link className={s.action} to={rank==='E'?'/arena?mode=rank':'/social/clans'}>{rank==='E'?'Earn Rank D to join a clan':'Find a clan'}<ArrowRight/></Link>:
                cleared?<strong>Challenge cleared</strong>:<Link className={s.action} to={'/exam/active?mode='+mode}><Camera/>Camera trial<ArrowRight/></Link>}
              <Link className={s.secondary} to={'/exam/active?mode='+mode+'&practice=1'}><Swords/>Practice without camera</Link>
            </>}
            {mode==='raid' && <div className={s.payouts}>
              <div>
                <Coins size={22} aria-hidden/>
                <div><span>{cleared?'Claimed today':'Daily · Your camera clear'}</span>
                  <b>{trialReward(trial)}</b>
                  <small>Clear all {trial.goals.length} stages for 2 personal damage. Your first clear each week also earns <TokenIcon size={15}/> 1 Hunter Token.</small>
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
              <p>Stand side-on for three hand prompts. Each stage starts after you hold its starting position for 3 seconds. You have four minutes per stage and 45 seconds of rest. After rest, the camera waits for you. Use a front or side view for the exercises. Stop if you feel pain or dizziness.</p>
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
        {category.id==='training' && selected!=='rank' && <Link className={s.secondary} to="/recalibration"><Camera/>Hunter Assessment · {assessment.data?.history.length?'Review stats':'Set stats'}</Link>}
      </aside>
    </div>
  </Hub>;
}
