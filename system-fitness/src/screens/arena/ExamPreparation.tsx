import { Link } from 'react-router-dom';
import { Camera, ChevronRight, Check, LockKeyhole } from 'lucide-react';
import { benchmarkLink, examProgress, prepState, rehearsal } from '../../lib/examProgress';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';
import { MOVES, type Trial } from '../../lib/trials';
import type { Journal } from '../../services/arena';
import { readActiveRestrictions, readFatigue } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import s from './Arena.module.css';
import p from './ExamPreparation.module.css';

const poses={squat:1,push:3,plank:5};
export function Benchmarks({stats}:{stats:Journal}){
  const blocked=restrictedMoves(['push','squat','plank'],readActiveRestrictions());
  return <section className={s.card+' '+s.accent}>
    <span className={s.label}>Personal records</span>
    <h2>Camera benchmarks</h2>
    <p>Measure one movement beyond the exam target. Stop when you choose, up to four minutes. Saved checks count toward activity and fatigue only.</p>
    {(['squat','push','plank'] as const).map(move=>{
      const record=stats.records?.[move];
      const paused=blocked.includes(move);
      return <Link className={s.drill} key={move} to={paused?'/fatigue/injury':benchmarkLink(move)}>
        <img src={'/arena/pose-'+poses[move]+'.webp'} alt=""/>
        <span>{MOVES[move].name}<small>{paused?'Paused · Review restrictions':record?.checks?
          'Best '+record.benchmark+' · Last '+record.latest+' '+MOVES[move].unit:'Set your first record'}</small></span>
        {paused?<LockKeyhole size={18}/>:<Camera size={20}/>}
      </Link>;
    })}
  </section>;
}

export function ExamPreparation({trial,stats}:{trial:Trial;stats:Journal}){
  const blocked=restrictedMoves(trial.movements,readActiveRestrictions());
  const last=stats.latest.find(r=>r.mode==='rank' && r.target===trial.target && !r.interrupted);
  const attempt=last && rehearsal(trial,last.results);
  const tired=readFatigue().value>75;
  const {rows,met,focus}=examProgress(trial,stats.latest,stats.records??{},blocked);
  return <section className={s.card+' '+s.accent}>
    <div className={s.head}><span className={s.label}>Rank {trial.target} preparation</span>
      <span className={s.tag}>{met} / {rows.length} targets met</span></div>
    <h2>{focus?'Next focus · '+MOVES[focus.move].name:blocked.length?'Review restrictions':tired?'Recovery before rehearsal':'Ready for a rehearsal'}</h2>
    <small>Best camera sets in the last 28 days against each hardest stage. A missed movement starts from that attempt.</small>
    <div className={p.grid}>{rows.map(row=>{
      const {name,unit}=MOVES[row.move];
      const improved=row.measured-(row.failed?.amount??0);
      return <Link key={row.move} className={p.metric} data-met={!row.remaining} to={row.blocked?'/fatigue/injury':benchmarkLink(row.move)}>
        <img src={'/arena/pose-'+poses[row.move]+'.webp'} alt=""/>
        <div>
          <div className={p.line}><b>{name}</b><span>{row.measured} / {row.goal} {unit}</span></div>
          <div className={p.track}><i style={{width:row.ratio*100+'%'}}/></div>
          <small>{row.blocked?'Paused · Review restrictions':row.stale?'Recheck on camera':row.remaining?row.remaining+' '+unit+' to go':'Target met'} · Best {row.best} {unit}</small>
          {row.stages.length>1 && <small>Sequence · {row.stages.join(' → ')} {unit}</small>}
          {row.failed && <small>Last exam {row.failed.amount} / {row.failed.goal}{improved>0?' · +'+improved+' since then':''}</small>}
        </div>
        {row.blocked?<LockKeyhole/>:row.remaining?<ChevronRight/>:<Check/>}
      </Link>;
    })}</div>
    {attempt && <small>Last exam · {attempt.cleared} / {trial.goals.length} stages cleared{attempt.repeat?' · Missed a repeat set':''}</small>}
    {tired && <p>High fatigue · Review recovery before another attempt.</p>}
    {focus && <>
      <Link className={s.secondary} to={benchmarkLink(focus.move)}><Camera/>Check {MOVES[focus.move].name.toLowerCase()}</Link>
      {legacyTrainingEnabled && <Link className={s.back} to="/session/focus" state={prepState(focus.move)}>
        Train {MOVES[focus.move].name.toLowerCase()} first <ChevronRight size={15}/>
      </Link>}
    </>}
    {!blocked.length && <Link className={s.secondary} to="/exam/active?mode=rank&practice=mock">Mock exam · Camera</Link>}
    <small>Single sets don’t demonstrate the full sequence. Rehearse repeated stages in order. Only a scored exam can award a rank.</small>
  </section>;
}
