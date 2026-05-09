import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, CornerBrackets, ScanLines } from '../../components';
import { computeIdentitySkillProgress } from '../../lib/formulas';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import styles from './AdvancedAnalyticsScreen.module.css';

type SeriesPoint = {
  value: number;
  label: string;
};

const STAT_META = [
  { key: 'strength' as const, label: 'Strength', color: '#00b8ff' },
  { key: 'speed' as const, label: 'Speed', color: '#00ff88' },
  { key: 'stamina' as const, label: 'Stamina', color: '#ffc040' },
  { key: 'discipline' as const, label: 'Discipline', color: '#ff7a20' },
];

function buildPolyline(points: SeriesPoint[], width: number, height: number): string {
  if (points.length === 0) return '';
  const max = Math.max(...points.map((point) => point.value), 1);
  const min = Math.min(...points.map((point) => point.value), 0);
  const range = Math.max(max - min, 1);

  return points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
    const y = height - ((point.value - min) / range) * height;
    return `${x},${y}`;
  }).join(' ');
}

function normalizeSeries(values: number[], fallback: number): SeriesPoint[] {
  if (values.length === 0) {
    return Array.from({ length: 6 }, (_, index) => ({
      value: fallback,
      label: `${index + 1}`,
    }));
  }
  return values.map((value, index) => ({ value, label: `${index + 1}` }));
}

function GraphCard({
  title,
  color,
  series,
}: {
  title: string;
  color: string;
  series: SeriesPoint[];
}) {
  const min = Math.min(...series.map((point) => point.value));
  const max = Math.max(...series.map((point) => point.value));

  return (
    <div className={styles.graphCard}>
      <div className={styles.graphHead}>
        <span className={styles.graphTitle}>{title}</span>
        <span className={styles.graphMeta} style={{ color }}>
          {series.length} pts
        </span>
      </div>

      <svg className={styles.graphSvg} viewBox="0 0 300 120" preserveAspectRatio="none">
        {[0, 1, 2, 3].map((line) => (
          <line
            key={line}
            x1="0"
            y1={line * 40}
            x2="300"
            y2={line * 40}
            stroke="#0d2a46"
            strokeWidth="1"
          />
        ))}
        <polyline
          points={buildPolyline(series, 300, 120)}
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>

      <div className={styles.graphLabels}>
        <span>min {min}</span>
        <span>max {max}</span>
      </div>
    </div>
  );
}

export function AdvancedAnalyticsScreen() {
  const navigate = useNavigate();
  const progression = readProgression();
  const rankColor = getRankTheme(progression.rank as Rank).c;

  const analystSkill = useMemo(() => {
    return computeIdentitySkillProgress({
      totalSessions: progression.totalSessionsCompleted,
      sessionsByType: progression.sessionsByType,
      highSqsSessionCount: progression.highSqsSessionCount,
      hasInteractedWithClan: progression.hasInteractedWithClan,
      streakDays: progression.streakDays,
      rank: progression.rank as Rank,
      sessionLocations: progression.sessionLocations ?? [],
      justRightStreak: progression.justRightStreak ?? 0,
      nightSessionCount: progression.nightSessionCount ?? 0,
    }).find((skill) => skill.skillId === 'analyst');
  }, [progression]);

  const statHistory = progression.statHistory ?? [];
  const sqsHistory = progression.sqsHistory ?? [];

  const graphs = STAT_META.map((stat) => ({
    title: stat.label,
    color: stat.color,
    series: normalizeSeries(
      statHistory.slice(-30).map((entry) => entry[stat.key]),
      progression.stats[stat.key],
    ),
  }));

  const sqsSeries = normalizeSeries(
    sqsHistory.slice(-30).map((entry) => entry.sqs),
    progression.recentSessionSqs.slice(-1)[0] ?? 0,
  );

  return (
    <AppShell bottomNav={<BottomNav rankColor={rankColor} />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color={rankColor} />
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate('/stats')}>
            {'<-'} Stats
          </button>
          <p className={styles.sysTag}>// ADVANCED ANALYTICS</p>
          <h1 className={styles.heading}>Analyst terminal</h1>

          {!analystSkill?.isUnlocked ? (
            <div className={styles.lockedCard}>
              <p className={styles.lockedLabel}>ANALYST LOCKED</p>
              <p className={styles.lockedTitle}>Detailed historical graphs unavailable</p>
              <p className={styles.lockedCopy}>Complete 60 sessions with SQS above 85</p>
            </div>
          ) : (
            <>
              <div className={styles.grid}>
                {graphs.map((graph) => (
                  <GraphCard
                    key={graph.title}
                    title={graph.title}
                    color={graph.color}
                    series={graph.series}
                  />
                ))}
              </div>

              <GraphCard title="SQS trend" color={rankColor} series={sqsSeries} />
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
