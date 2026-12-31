import {ratingPercent} from '../../lib/starterStats';
import {effectiveRating,useAssessment,type Attribute} from '../../services/hunterAssessment';
import { useNavigate } from 'react-router-dom';
import { OrnateCard } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { computeIdentitySkillProgress } from '../../lib/formulas';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import styles from './StatsScreen.module.css';

const radarAngles=Array.from({length:5},(_,i)=>-90+72*i);
function radarPoints(values: number[],max:number): string {
  const cx = 80;
  const cy = 80;
  const r = 60;
  return values.map((v, i) => {
    const pct = ratingPercent(v,max)/100;
    const rad = (radarAngles[i] * Math.PI) / 180;
    return `${cx + r * pct * Math.cos(rad)},${cy + r * pct * Math.sin(rad)}`;
  }).join(' ');
}

export function StatsScreen() {
  const navigate = useNavigate();
  const prog = readProgression();
  const {data,error,request}=useAssessment();
  if (!data) return <div className={styles.screen}>
    <button className={styles.back} onClick={() => navigate(-1)}>Back</button>
    {error ? <button className={styles.back} onClick={()=>void request().catch(()=>{})}>Stats unavailable · Retry</button>
      : <p role="status">Loading stats…</p>}
  </div>;
  const measured=data.history[0]?.scores;
  const rating=(key:Attribute)=>effectiveRating(data,key);
  const theme = getRankTheme(prog.rank);
  const color = theme.c;

  const analystUnlocked = computeIdentitySkillProgress({
    totalSessions: prog.totalSessionsCompleted,
    sessionsByType: prog.sessionsByType,
    highSqsSessionCount: prog.highSqsSessionCount,
    hasInteractedWithClan: prog.hasInteractedWithClan,
    streakDays: prog.streakDays,
    rank: prog.rank as Rank,
    justRightStreak: prog.justRightStreak ?? 0,
    nightSessionCount: prog.nightSessionCount ?? 0,
  }).some((skill) => skill.skillId === 'analyst' && skill.isUnlocked);

  const max=data.ratingCap??100;
  const STATS = [
    { key: 'strength', label: 'Strength', value: rating('strength'), max, color: '#00b8ff' },
    { key: 'stamina', label: 'Stamina', value: rating('stamina'), max, color: '#00ff88' },
    { key: 'speed', label: 'Speed', value: rating('speed'), max, color: '#ffc040' },
    { key: 'agility', label: 'Agility', value:rating('agility'),max,color:'#cf94ff' },
    { key: 'endurance',label:'Endurance',value:rating('endurance'),max,color:'#58d7f3' },
  ] as const;

  const vals = STATS.map(s => s.value);
  const tested = STATS.filter(s=>measured?.[s.key]!=null);
  const strongest = tested.reduce((a, b) => a.value > b.value ? a : b, tested[0]);
  const weakest = tested.reduce((a, b) => a.value < b.value ? a : b, tested[0]);

  return (
    <div className={styles.screen} style={{ background: 'var(--night)' }}>
      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate(-1)}>{'<-'} Back</button>
        <h1 className={styles.title}>Stats</h1>
        <span className={styles.sysTag} style={{ color }}>STATS</span>
      </div>

      <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span style={{ opacity: 0.5 }}>■</span> Radar profile · Max {max}
      </div>
      <button className={styles.back} onClick={()=>navigate('/recalibration')}>{measured?'Review assessment history':'Provisional · Take Hunter Assessment'}</button>
      <OrnateCard accent={color}>
        <div className={styles.radarWrap}>
          <svg viewBox="0 0 160 160" className={styles.radar}>
            {[0.25, 0.5, 0.75, 1].map(r => (
              <polygon
                key={r}
                points={radarPoints(STATS.map(()=>max*r),max)}
                fill="none"
                stroke="var(--color-b1)"
                strokeWidth="0.5"
              />
            ))}
            {radarAngles.map((a, i) => {
              const rad = a * Math.PI / 180;
              return (
                <line
                  key={i}
                  x1={80}
                  y1={80}
                  x2={80 + 60 * Math.cos(rad)}
                  y2={80 + 60 * Math.sin(rad)}
                  stroke="var(--color-b1)"
                  strokeWidth="0.5"
                />
              );
            })}
            <polygon
              points={radarPoints(vals,max)}
              fill="rgba(0, 184, 255,0.15)"
              stroke={color}
              strokeWidth="1"
            />
            {STATS.map((s, i) => {
              const rad = radarAngles[i] * Math.PI / 180;
              const lx = 80 + 72 * Math.cos(rad);
              const ly = 80 + 72 * Math.sin(rad);
              return (
                <text key={s.key} x={lx} y={ly} fontSize="7" fill={s.color} textAnchor="middle" dominantBaseline="middle">
                  {s.label.slice(0, 3).toUpperCase()}
                </text>
              );
            })}
          </svg>
        </div>
      </OrnateCard>

      <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 12 }}>
        <span style={{ opacity: 0.5 }}>■</span> Stat breakdown
      </div>
      <div className={styles.statList}>
        {STATS.map(s => (
          <OrnateCard key={s.key} accent={s.color}>
            <div className={styles.statCard} style={{ borderLeftColor: 'transparent', background: 'transparent', border: 'none', padding: 0 }}>
              <div className={styles.statCardTop}>
                <span className={styles.statLabel}>{s.label}{measured?.[s.key]==null?' · Starter':''}</span>
                <span className={styles.statValue} style={{ color: s.color }}>{s.value}</span>
              </div>
              <div className={styles.statTrack}>
                <div className={styles.statFill} style={{ width: ratingPercent(s.value,s.max)+'%', background: s.color }} />
              </div>
            </div>
          </OrnateCard>
        ))}
      </div>

      {tested.length>1 && strongest.value!==weakest.value && <div className={styles.summaryRow}>
        <OrnateCard accent={strongest.color}>
          <div className={styles.summaryBox} style={{ background: 'transparent', border: 'none', padding: 0 }}>
            <p className={styles.summaryLabel}>Strongest</p>
            <p className={styles.summaryVal} style={{ color: strongest.color }}>{strongest.label}</p>
          </div>
        </OrnateCard>
        <OrnateCard accent={weakest.color}>
          <div className={styles.summaryBox} style={{ background: 'transparent', border: 'none', padding: 0 }}>
            <p className={styles.summaryLabel}>Needs work</p>
            <p className={styles.summaryVal} style={{ color: weakest.color }}>{weakest.label}</p>
          </div>
        </OrnateCard>
      </div>}

      <button
        className={styles.back}
        style={{
          alignSelf: 'stretch',
          marginTop: 16,
          padding: '12px 14px',
          border: analystUnlocked ? '1px solid #00b8ff' : '1px solid #0d2a46',
          borderRadius: 12,
          background: analystUnlocked ? 'rgba(0, 184, 255,0.12)' : '#111025',
          color: analystUnlocked ? '#7ec8e8' : 'var(--color-text-2)',
        }}
        onClick={() => navigate('/stats/analytics')}
      >
        {analystUnlocked ? 'Advanced analytics ->' : 'Advanced analytics locked - Analyst required'}
      </button>
    </div>
  );
}
