import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Camera, LockKeyhole, ShieldCheck, Timer } from 'lucide-react';
import { benchmarkLink } from '../../lib/examProgress';
import { MOVES, practiceTrial, type Move } from '../../lib/trials';
import type { Journal } from '../../services/arena';
import { readActiveRestrictions } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { MovementArt, MovementCard, MovementLink } from './MovementCard';
import s from './PracticeGrounds.module.css';

const moves:Move[]=['squat','push','plank'];

export function PracticeGrounds({stats}:{stats?:Journal}){
  const heading=useId();
  const blocked=restrictedMoves(moves,readActiveRestrictions());
  return <>
    <section className={s.practice} aria-labelledby={heading}>
      <div className={s.header}>
        <h2 id={heading}>Practice grounds</h2>
        <span><ShieldCheck size={15} aria-hidden/>No scores saved</span>
      </div>
      <div className={s.choices}>
        {moves.map(move=>{
          const restricted=blocked.includes(move);
          const {name,unit}=MOVES[move];
          return <Link key={move} className={s.tile} data-move={move} data-restricted={restricted}
            to={restricted?'/fatigue/injury':'/exam/active?practice=camera&move='+move}
            aria-description={restricted?'Review movement restrictions':'Private camera practice with on-device feedback'}>
            <MovementArt move={move}/>
            <b>{name}</b>{' '}
            <span>{restricted?<><LockKeyhole aria-hidden/>Restricted</>:
              <><Camera aria-hidden/>{practiceTrial(move).goals[0]} {unit}</>}</span>
          </Link>;
        })}
      </div>
    </section>
    {stats && <MovementCard title="Camera benchmarks" meta={<><Timer aria-hidden/>4 min max</>}
      note="Saved sets add activity and fatigue.">
      {moves.map(move=>{
        const record=stats.records?.[move];
        const unit=MOVES[move].unit;
        const best=record?.checks?record.benchmark:null;
        return <MovementLink key={move} move={move} blocked={blocked.includes(move)} to={benchmarkLink(move)}
          value={best!=null?'Best '+best+' '+unit:'Set record'}>
          {best!=null && record?.latest!=null && record.checks>1 && <small>Last {record.latest} {unit}</small>}
        </MovementLink>;
      })}
    </MovementCard>}
  </>;
}
