import { useState, useEffect } from 'react';
import { AppShell, ScanLines, CornerBrackets, RankSigil } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import type { ShareCard } from '../../domain/types';
import styles from './Social.module.css';

export function ShareCardScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const [card, setCard] = useState<ShareCard | null>(null);

  useEffect(() => {
    services.social.getShareCard(userId).then(setCard);
  }, [userId]);

  if (!card) return null;

  const color = getRankTheme(card.rank).c;

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.shareCenter}>
          <p className={styles.sysTag} style={{ textAlign: 'center' }}>// Share rank-up card</p>

          <div className={styles.shareCardOuter}>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, background: '#00b8ff' }} />
            <p className={styles.shareCardMeta}>SYSTEM FITNESS // RANK UP</p>

            <div className={styles.shareCardHero}>
              <RankSigil rank={card.rank} size={52} animated={true} />
              <div>
                <p style={{ fontSize: 16, fontWeight: 500, color: '#7ec8e8' }}>{card.name}</p>
                <p style={{ fontSize: 10, color, fontWeight: 500, marginTop: 2 }}>Advanced to Rank {card.rank}</p>
                <p style={{ fontSize: 9, color: '#0d2a46', marginTop: 1 }}>Elite Hunter · &ldquo;{card.title}&rdquo;</p>
              </div>
            </div>

            <div className={styles.statsGrid3} style={{ marginBottom: 12 }}>
              {card.stats.strength != null && (
                <div className={styles.statBox}><p style={{ fontSize: 15, fontWeight: 500, color }}>{card.stats.strength}</p><p className={styles.statBoxLabel}>Strength</p></div>
              )}
              {card.stats.stamina != null && (
                <div className={styles.statBox}><p style={{ fontSize: 15, fontWeight: 500, color }}>{card.stats.stamina}</p><p className={styles.statBoxLabel}>Stamina</p></div>
              )}
              <div className={styles.statBox}><p style={{ fontSize: 15, fontWeight: 500, color }}>{card.streakDays}</p><p className={styles.statBoxLabel}>Streak</p></div>
            </div>

            <p className={styles.shareCardWatermark}>systemfitness.app</p>
          </div>

          <button className={styles.cta} style={{ width: '100%' }}>
            Share to social
            <div className={styles.shimmer} />
          </button>
          <button className={styles.secondaryBtn} style={{ width: '100%' }}>Save image</button>
        </div>
      </div>
    </AppShell>
  );
}
