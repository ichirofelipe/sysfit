import { AppShell, BottomNav, CornerBrackets, RankSigil, ScanLines } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import { useNavigate } from 'react-router-dom';
import styles from './Social.module.css';

type FeedItem = {
  type: 'rank-up' | 'achievement' | 'milestone';
  playerName: string;
  rank: Rank;
  timestamp: string;
  detail: string;
};

const PLAYER_NAMES = ['Vex', 'Mira', 'Taro', 'Sola', 'Kestrel', 'Nova', 'Lune', 'Rook', 'Ember', 'Kael'];
const RANKS: Rank[] = ['D', 'C', 'B', 'A', 'S', 'SS'];
function buildFeed(): FeedItem[] {
  return Array.from({ length: 20 }, (_, index) => {
    const name = PLAYER_NAMES[index % PLAYER_NAMES.length];
    const rank = RANKS[index % RANKS.length];
    const type = (['rank-up', 'achievement', 'milestone'] as const)[index % 3];
    const timestamp = index < 3 ? `${index + 1}h ago` : index < 10 ? 'yesterday' : `${index + 1}d ago`;
    const detail =
      type === 'rank-up'
        ? `${name} reached Rank ${rank}`
        : type === 'achievement'
        ? `${name} unlocked Iron Specialist`
        : `${name} completed ${(index + 1) * 5} sessions`;
    return { type, playerName: name, rank, timestamp, detail };
  });
}

export function GlobalActivityFeedScreen() {
  const navigate = useNavigate();
  const progression = readProgression();
  const rank = progression.rank as Rank;
  const color = getRankTheme(rank).c;
  const unlocked = ['S', 'SS', 'SSS', 'Monarch'].includes(rank);
  const items = buildFeed();

  return (
    <AppShell bottomNav={<BottomNav rankColor={color} />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.content}>
          <div className={styles.row} style={{ marginBottom: 12 }}>
            <button className={styles.backLink} onClick={() => navigate('/home')}>Home</button>
            <button className={styles.backLink} onClick={() => navigate('/social/hall-of-fame')}>Hall of Fame -&gt;</button>
          </div>
          <p className={styles.sysTag}>// Global activity feed</p>
          <h1 className={styles.title}>Community pulse</h1>

          {!unlocked ? (
            <div className={styles.card}>
              <p className={styles.cardTag}>Locked</p>
              <p style={{ color: '#7ec8e8', fontSize: 14 }}>Unlocks at Rank S</p>
            </div>
          ) : (
            <div className={styles.clanList}>
              {items.map((item, index) => (
                <div key={`${item.playerName}-${index}`} className={styles.card} style={{ borderLeft: `3px solid ${getRankTheme(item.rank).c}` }}>
                  <div className={styles.row} style={{ alignItems: 'center', gap: 12 }}>
                    <RankSigil rank={item.rank} size={28} animated={false} />
                    <div style={{ flex: 1 }}>
                      <p style={{ color: '#F5F3FF', fontSize: 13, marginBottom: 4 }}>{item.detail}</p>
                      <p style={{ color: '#6d6897', fontSize: 10, fontFamily: 'var(--font-mono)' }}>{item.timestamp}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
