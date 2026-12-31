import { ShieldCheck, Timer } from 'lucide-react';
import { benchmarkLink } from '../../lib/examProgress';
import { MOVES, practiceTrial, type Move } from '../../lib/trials';
import type { Journal } from '../../services/arena';
import { readActiveRestrictions } from '../../services/sessionPersistence';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { MovementCard, MovementLink } from './MovementCard';

const moves:Move[]=['squat','push','plank'];

export function PracticeGrounds({stats}:{stats?:Journal}){
  const blocked=restrictedMoves(moves,readActiveRestrictions());
  return <>
    <MovementCard title="Practice grounds" meta={<><ShieldCheck aria-hidden/>Private</>}
      note="On-device feedback. No scores saved.">
      {moves.map(move=><MovementLink key={move} move={move} blocked={blocked.includes(move)}
        to={'/exam/active?practice=camera&move='+move}
        value={practiceTrial(move).goals[0]+' '+MOVES[move].unit}/>)}
    </MovementCard>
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
