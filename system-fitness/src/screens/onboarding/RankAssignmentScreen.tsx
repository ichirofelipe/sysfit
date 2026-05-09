import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, RankSigil, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './RankAssignmentScreen.module.css';

const RANK_TITLES: Record<string, string> = {
  E: 'Unranked Hunter', D: 'Tracker', C: 'Warrior',
  B: 'Knight', A: 'Champion', S: 'Monarch',
  SS: 'Transcendent', SSS: 'Mythic', Monarch: 'Monarch',
};

const STAT_META = [
  { key: 'strength' as const, label: 'STR', color: '#00b8ff' },
  { key: 'speed'    as const, label: 'SPD', color: '#00ff88' },
  { key: 'stamina'  as const, label: 'STA', color: '#ffc040' },
];

export function RankAssignmentScreen() {
  const navigate = useNavigate();
  const assessmentResult = useOnboardingStore(s => s.assessmentResult);
  const setRankState = useOnboardingStore(s => s.setRankState);

  const rank = assessmentResult?.assignedRank ?? 'E';
  const color = getRankTheme(rank).c;
  const title = RANK_TITLES[rank] ?? 'Hunter';

  useEffect(() => {
    if (!assessmentResult) return;
    setRankState({
      currentRank: assessmentResult.assignedRank,
      level: 1,
      xp: 0,
      xpToNext: 100,
      title: RANK_TITLES[assessmentResult.assignedRank] ?? 'Hunter',
    });
  }, [assessmentResult, setRankState]);

  return (
    <div className={styles.screen}>
      <ScanLines />
      {/* Background SVG */}
      <svg className={styles.bgArt} viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none">
        <circle cx="195" cy="380" r="280" stroke="#0d0d22" strokeWidth="0.5" />
        <circle cx="195" cy="380" r="180" stroke="#0d0d1e" strokeWidth="0.5" />
        <circle cx="195" cy="380" r="90" stroke="#0d0d1e" strokeWidth="0.5" />
        <line x1="195" y1="0" x2="195" y2="844" stroke="#0d0d22" strokeWidth="0.4" />
        <line x1="0" y1="380" x2="390" y2="380" stroke="#0d0d22" strokeWidth="0.4" />
      </svg>
      <CornerBrackets color={color} />

      <div className={styles.content}>
        <p className={styles.sysTag}>Rank assignment complete</p>

        {/* Big hex sigil */}
        <div className={styles.hexWrap}>
          <RankSigil rank={rank} size={160} animated={true} />
        </div>

        <p className={styles.rankTitle} style={{ color }}>Rank {rank}</p>
        <p className={styles.rankName}>{title}</p>

        {/* Mini stats */}
        {assessmentResult && (
          <div className={styles.miniStats}>
            {STAT_META.map(m => (
              <div key={m.key} className={styles.mstat}>
                <span className={styles.mstatVal} style={{ color: m.color }}>
                  {assessmentResult.stats[m.key]}
                </span>
                <span className={styles.mstatLabel}>{m.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Level 1 XP bar */}
        <div className={styles.xpWrap}>
          <div className={styles.xpRow}>
            <span>Level 1</span>
            <span>0 / 100 XP</span>
          </div>
          <div className={styles.xpTrack} style={{ borderColor: color }}>
            <div className={styles.xpFill} style={{ width: '0%', background: color }} />
          </div>
        </div>

        <button className={styles.continueBtn} style={{ background: color }}
          onClick={() => navigate('/onboarding/mission')}>
          Accept first mission
        </button>
      </div>
    </div>
  );
}
