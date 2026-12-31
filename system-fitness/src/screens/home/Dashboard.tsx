import { Navigate, useSearchParams } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { getNextManualExamTarget, xpForLevel } from '../../lib/formulas';
import { readProgression } from '../../services/sessionPersistence';
import { RANK_TITLES } from '../../services/supabaseProgression';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';
import s from './Dashboard.module.css';

export function RankCore() {
  const { rank, level, xp } = readProgression();
  const target = rank==='SSS'?'Monarch':getNextManualExamTarget(rank);
  const percent = Math.min(100, Math.floor(xp / xpForLevel(level) * 100));
  const ranks = ['E','D','C','B','A','S','SS','SSS','Monarch'];
  return <section className={s.core}>
    <h2>Rank progression</h2>
    <div className={s.orbit}>
      <svg viewBox="0 0 320 320" aria-hidden>
        <defs><linearGradient id="coreStroke"><stop stopColor="#327aff"/><stop offset="1" stopColor="#53f6ff"/></linearGradient></defs>
        {[73,89,101,126].map(r => <circle key={r} cx="160" cy="160" r={r} fill="none" stroke="#355888" strokeWidth="1" />)}
        <circle cx="160" cy="160" r="95" stroke="#4b9cff" strokeWidth="4" fill="none" strokeDasharray="1 6" />
        <circle cx="160" cy="160" r="80" stroke="#203b60" strokeWidth="5" fill="none"/>
        <circle cx="160" cy="160" r="80" stroke="url(#coreStroke)" strokeWidth="5" fill="none" pathLength="100"
          strokeDasharray={`${percent} 100`} strokeLinecap="round" transform="rotate(-90 160 160)"/>
        <path d="M107 160L134 115H186L213 160L186 205H134Z" stroke="url(#coreStroke)" strokeWidth="2" fill="#193c63" />
      </svg>
      <strong>{rank === 'Monarch' ? 'M' : rank}</strong>
      {ranks.map((r,i) => {
        const theta = i * 2 * Math.PI / ranks.length;
        const reached = i <= ranks.indexOf(rank);
        return <span key={r} aria-label={r + (reached ? ' reached' : ' locked')} data-current={r === rank}
          data-reached={reached} style={{left: (50+39.375*Math.sin(theta))+'%', top: (50-39.375*Math.cos(theta))+'%'}}>
          {r === 'Monarch' ? 'M' : r}{!reached && <LockKeyhole size={9} />}
        </span>;
      })}
    </div>
    <h2>{RANK_TITLES[rank]}</h2>
    <p>Level {level} · {percent}% to next level</p>
    {target && <p>Next trial · Rank {target}</p>}
  </section>;
}

// Keep bookmarks to the old dashboard and its activity / rank tabs working.
export function Dashboard() {
  const [params]=useSearchParams();
  if(params.get('view')==='activity')return <Navigate to={legacyTrainingEnabled?'/missions?tab=activity':'/profile?tab=record'} replace/>;
  if(params.get('view')==='rank')return <Navigate to="/arena?mode=rank" replace/>;
  return <Navigate to="/feed" replace/>;
}
