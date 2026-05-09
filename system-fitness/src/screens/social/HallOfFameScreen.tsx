import { useMemo, useState } from 'react';
import { AppShell, BottomNav, CornerBrackets, RankSigil, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import { useNavigate } from 'react-router-dom';
import styles from './Social.module.css';

type TabKey = 'rank' | 'streak' | 'sqs';

type Entry = {
  name: string;
  rank: Rank;
  value: number;
  title: string;
};

function buildEntries(tab: TabKey): Entry[] {
  return Array.from({ length: 20 }, (_, index) => ({
    name: ['Vex', 'Mira', 'Taro', 'Sola', 'Kestrel', 'Nova', 'Lune', 'Rook'][index % 8] + ` ${index + 1}`,
    rank: (['S', 'SS', 'A', 'SSS', 'B', 'S'] as Rank[])[index % 6],
    value: tab === 'rank' ? 3000 - index * 70 : tab === 'streak' ? 240 - index * 6 : 97 - index,
    title: tab === 'rank' ? 'Apex Sovereign' : tab === 'streak' ? 'Streak keeper' : 'SQS elite',
  }));
}

export function HallOfFameScreen() {
  const navigate = useNavigate();
  const progression = readProgression();
  const rank = progression.rank as Rank;
  const color = getRankTheme(rank).c;
  const unlocked = ['S', 'SS', 'SSS', 'Monarch'].includes(rank);
  const [tab, setTab] = useState<TabKey>('rank');
  const entries = useMemo(() => buildEntries(tab), [tab]);

  const yourStanding = {
    rank: 18,
    streak: progression.streakDays || 3,
    sqs: progression.recentSessionSqs.length > 0
      ? Math.round(progression.recentSessionSqs.reduce((a, b) => a + b, 0) / progression.recentSessionSqs.length)
      : 0,
  };

  return (
    <AppShell bottomNav={<BottomNav rankColor={color} />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.content}>
          <div className={styles.row} style={{ marginBottom: 12 }}>
            <button className={styles.backLink} onClick={() => navigate('/social/feed')}>Feed</button>
          </div>
          <p className={styles.sysTag}>// Hall of fame</p>
          <h1 className={styles.title}>The upper ledger</h1>

          {!unlocked ? (
            <div className={styles.card}>
              <p className={styles.cardTag}>Locked</p>
              <p style={{ color: '#7ec8e8', fontSize: 14 }}>Unlocks at Rank S</p>
            </div>
          ) : (
            <>
              <div className={styles.row} style={{ gap: 8, marginBottom: 12 }}>
                {([
                  ['rank', 'Rank Leaders'],
                  ['streak', 'Streak Records'],
                  ['sqs', 'SQS Elite'],
                ] as Array<[TabKey, string]>).map(([key, label]) => (
                  <button
                    key={key}
                    className={styles.backLink}
                    style={tab === key ? { color: '#7ec8e8' } : undefined}
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className={styles.clanList}>
                {entries.map((entry, index) => (
                  <div key={`${entry.name}-${tab}`} className={styles.card}>
                    <div className={styles.row} style={{ alignItems: 'center', gap: 10 }}>
                      <span style={{ width: 24, color: index === 0 ? '#ffc040' : index === 1 ? '#A8A9AD' : index === 2 ? '#CD7F32' : '#6d6897' }}>
                        #{index + 1}
                      </span>
                      <RankSigil rank={entry.rank} size={28} animated={false} />
                      <div style={{ flex: 1 }}>
                        <p style={{ color: '#F5F3FF', fontSize: 13 }}>{entry.name}</p>
                        <p style={{ color: '#6d6897', fontSize: 10 }}>{entry.title}</p>
                      </div>
                      <span style={{ color: getRankTheme(entry.rank).c, fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {entry.value}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.card} style={{ position: 'sticky', bottom: 84 }}>
                <p className={styles.cardTag}>Your standing</p>
                <p style={{ color: '#7ec8e8', fontSize: 12 }}>Rank leaders: #{yourStanding.rank}</p>
                <p style={{ color: '#7ec8e8', fontSize: 12 }}>Streak record: {yourStanding.streak} days</p>
                <p style={{ color: '#7ec8e8', fontSize: 12 }}>SQS elite: {yourStanding.sqs}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
