import { portraits,type HunterArt } from '../../lib/hunterArt';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronRight, Coins, RotateCcw, ScanLine, Timer } from 'lucide-react';
import type { MissionSummary } from '../../domain/types';
import { services } from '../../services';
import { getLocalMissionDayKey, readPendingCalibration } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import s from './MissionList.module.css';

export function MissionList({ filter = 'all', compact = false, portrait, note, paid }: {
  paid?:boolean;
  filter?: 'daily' | 'weekly' | 'all'; compact?: boolean; portrait?:HunterArt; note?: string;
}) {
  const userId = useAuthStore(state => state.currentUser?.id);
  const [now, setNow] = useState(Date.now);
  const [result, setResult] = useState<{ missions?: MissionSummary[]; failed?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const today = getLocalMissionDayKey(new Date(now));
  const pending = readPendingCalibration();
  const reset = new Date(Date.parse(today + 'T00:00:00+08:00') + 86400000 - now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (pending || !userId) return;
    let active = true;
    void services.missions.getActiveMissions(userId).then(
      missions => { if (active) setResult({ missions }); },
      () => { if (active) setResult({ failed: true }); },
    );
    return () => { active = false; };
  }, [userId, attempt, pending, today]);

  if (pending) return <Link className={s.row} to="/recalibration" state={{ context: 'rank-up' }}>
    <span className={s.icon}><ScanLine /></span>
    <span className={s.detail}><b>Calibrate your stats</b><small>Unlock missions for your new rank</small></span>
    <ChevronRight size={18} />
  </Link>;
  if (result?.failed) return <button className={s.row} onClick={() => { setResult(undefined); setAttempt(n => n + 1); }}>
    <RotateCcw size={20} /> Missions unavailable. Tap to retry.
  </button>;
  const all = result?.missions;
  if (!all) return <div className={s.loading} role="status">Loading missions…</div>;

  return <div className={s.list}>
    {(['daily', 'weekly'] as const).filter(kind => filter === 'all' || filter === kind).map(kind => {
      const missions = all.filter(m => m.type === kind);
      const daily = kind === 'daily';
      return <section key={kind}>
        <div className={s.heading} hidden={daily && !!portrait}>
          <h2>{daily ? 'Daily mission' : 'Weekly missions'}</h2>
          {daily ? <span title="Daily reset at midnight UTC+8"><Timer size={15} />Reset in {reset.getTime() === 86400000 ? '24:00:00' : reset.toISOString().slice(11,19)}</span>
            : compact ? <Link to="/missions?tab=weekly">View all <ChevronRight size={15} /></Link>
            : <span>{missions.filter(m => m.progress >= 1).length} / {missions.length}</span>}
        </div>
        {!missions.length && <p className={s.loading}>No missions available.</p>}
        {missions.map(m => {
          const done = m.progress >= 1;
          const cardio = m.id.includes('cardio');
          const badge = done ? 'clear' : daily ? 'daily' : cardio ? 'cardio' : 'strength';
          return <Link key={m.id} to={`/missions/${m.id}`}
            className={`${s.row} ${daily ? s.daily : ''} ${cardio ? s.cardio : ''} ${done ? s.done : ''}`}>
            {daily && portrait && <img className={s.portrait} alt="" src={portraits[portrait]}/>}
            {daily && portrait ? <span className={s.kicker}><Timer size={15}/>Daily mission · {reset.toISOString().slice(11,19)}</span> :
            <span className={s.icon}><img src={'/badges/'+badge+'.svg'} width="48" height="48" alt=""/></span>}
            <span className={s.detail}>
              <b>{m.title}</b>
              {!daily && !done && <small>{m.creditedToday?'Counted today · Next credit tomorrow':paid?'Next training credit tomorrow':'One credit per day · UTC+8'}</small>}
              {daily && note && <small>{note}</small>}
              {daily && paid?<small>Daily reward earned · Activity only</small>:<span className={s.rewards}>
                <span>+{m.xpReward} XP</span><span><Coins size={13} />{m.coinReward}</span>
              </span>}
            </span>
            {!daily && <span className={s.count}>{done ? 'Done' : `${Math.round(m.progress*(cardio?2:3))} / ${cardio?2:3}`}</span>}
            {(!daily || m.progress > 0) && <span className={s.track}><span style={{ width: `${m.progress * 100}%` }} /></span>}
            {daily && <span className={s.start}>{paid?'Train again':done ? 'Completed' : m.progress ? 'Retry mission' : 'Start mission'}{done ? <Check size={17}/> : <ArrowRight size={17} />}</span>}
          </Link>;
        })}
      </section>;
    })}
  </div>;
}
