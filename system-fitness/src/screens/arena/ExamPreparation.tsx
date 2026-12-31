import { Link } from 'react-router-dom';
import { Camera, ChevronRight } from 'lucide-react';
import { benchmarkLink, examProgress, prepState, rehearsal } from '../../lib/examProgress';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';
import { MOVES, type Trial } from '../../lib/trials';
import type { Journal } from '../../services/arena';
import { readActiveRestrictions, readFatigue } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { MovementLink } from './MovementCard';
import s from './Arena.module.css';
import p from './ExamPreparation.module.css';

export function ExamPreparation({trial,stats}:{trial:Trial;stats:Journal}){
  const blocked=restrictedMoves(trial.movements,readActiveRestrictions());
  const last=stats.latest.find(r=>r.mode==='rank' && r.target===trial.target && !r.interrupted);
  const attempt=last && rehearsal(trial,last.results);
  const tired=readFatigue().value>75;
  const {rows,met,focus}=examProgress(trial,stats.latest,stats.records??{},blocked);
  return <details className={s.fold+' '+p.practice}>
    <summary>Optional practice
      <small>Practice won’t unlock the exam or change your rank. Only passing the official exam earns you Rank {trial.target}.</small>
    </summary>
    <div className={p.content}>
      <div className={s.head}>
        <span className={s.label}>Practice goals</span>
        <span className={s.tag}>{met} / {rows.length} met</span>
      </div>
      <small>Best set in 28 days vs. hardest exam set.</small>
      <div>{rows.map(row=>{
        const {unit}=MOVES[row.move];
        const improved=row.measured-(row.failed?.amount??0);
        return <MovementLink key={row.move} move={row.move} to={benchmarkLink(row.move)}
          blocked={row.blocked} met={!row.remaining} value={row.measured+' / '+row.goal+' '+unit}>
          <span className={p.track} aria-hidden><i style={{width:row.ratio*100+'%'}}/></span>
          {focus?.move===row.move && <small className={p.focus}>Suggested practice</small>}
          {row.stale && <small>Recheck on camera · Best {row.best} {unit}</small>}
          {row.stages.length>1 && <small>Sets · {row.stages.join(' → ')} {unit}</small>}
          {row.failed && <small>Last exam {row.failed.amount} / {row.failed.goal}{improved>0?' · +'+improved+' since then':''}</small>}
        </MovementLink>;
      })}</div>
      {attempt && <small>Last exam · {attempt.cleared} / {trial.goals.length} stages cleared{attempt.repeat?' · Missed a repeat set':''}
        {rows.some(row=>row.failed) && ' · For the missed exercise, progress starts from that attempt.'}
      </small>}
      {tired && <p>High fatigue · Review recovery before another attempt.</p>}
      {focus && legacyTrainingEnabled && <Link className={s.back} to="/session/focus" state={prepState(focus.move)}>
        Train {MOVES[focus.move].name.toLowerCase()} first <ChevronRight size={15}/>
      </Link>}
      <small>Single sets save your results and add fatigue.</small>
      {!blocked.length && <>
        <Link className={s.secondary} to="/exam/active?mode=rank&practice=mock"><Camera/>Try a mock exam</Link>
        <small>Full sequence · No saved score or rewards</small>
      </>}
    </div>
  </details>;
}
