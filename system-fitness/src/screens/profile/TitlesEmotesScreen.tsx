import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, ScanLines } from '../../components';
import styles from './TitlesEmotesScreen.module.css';

const TITLES = [
  { id: 'iron-willed', name: 'Iron Willed', desc: 'Complete 50 strength missions', status: 'equipped' as const },
  { id: 'speed-demon', name: 'Speed Demon', desc: 'Reach Speed stat 80', status: 'available' as const },
  { id: 'the-relentless', name: 'The Relentless', desc: 'Maintain 30-day streak', status: 'locked' as const },
  { id: 'rank-climber', name: 'Rank Climber', desc: 'Advance 3 ranks', status: 'locked' as const },
];

const EMOTES = [
  { id: 'fist', symbol: '✊', name: 'Iron Fist', unlocked: true },
  { id: 'fire', symbol: '🔥', name: 'On Fire', unlocked: true },
  { id: 'lightning', symbol: '⚡', name: 'Lightning', unlocked: true },
  { id: 'skull', symbol: '💀', name: 'Grim', unlocked: false },
  { id: 'crown', symbol: '👑', name: 'Crown', unlocked: false },
  { id: 'star', symbol: '⭐', name: 'Star', unlocked: false },
  { id: 'ghost', symbol: '👻', name: 'Ghost', unlocked: false },
  { id: 'target', symbol: '🎯', name: 'Focus', unlocked: false },
];

export function TitlesEmotesScreen() {
  const navigate = useNavigate();
  const [equippedTitle, setEquippedTitle] = useState('iron-willed');

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#00b8ff" />
      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate(-1)}>← Profile</button>
        <span className={styles.sysTag}>// TITLES · EMOTES</span>
      </div>

      {/* Equipped panel */}
      <div className={styles.equippedPanel}>
        <p className={styles.panelLabel}>// Equipped title</p>
        <div className={styles.equippedRow}>
          <span className={styles.equippedName}>
            {TITLES.find(t => t.id === equippedTitle)?.name ?? '—'}
          </span>
          <span className={styles.activeBadge}>Active</span>
        </div>
      </div>

      {/* Titles list */}
      <div className={styles.section}>
        <p className={styles.sectionLabel}>Titles</p>
        {TITLES.map(t => (
          <div key={t.id} className={styles.titleRow}>
            <div className={styles.titleInfo}>
              <p className={styles.titleName}
                style={{ color: t.status === 'locked' ? '#0d2a46' : '#7ec8e8' }}>
                {t.name}
              </p>
              <p className={styles.titleDesc}
                style={{ color: t.status === 'locked' ? '#0d2a46' : '#0d2a46' }}>
                {t.desc}
              </p>
            </div>
            {t.status === 'equipped' ? (
              <span className={styles.statusEquipped}>Equipped</span>
            ) : t.status === 'available' ? (
              <button className={styles.equipBtn}
                onClick={() => setEquippedTitle(t.id)}>
                Equip
              </button>
            ) : (
              <span className={styles.statusLocked}>Locked</span>
            )}
          </div>
        ))}
      </div>

      {/* Emotes 4-col grid */}
      <div className={styles.section}>
        <p className={styles.sectionLabel}>Emotes</p>
        <div className={styles.emoteGrid}>
          {EMOTES.map(e => (
            <div key={e.id}
              className={`${styles.emoteSlot} ${e.unlocked ? styles.emoteUnlocked : styles.emoteLocked}`}>
              <span className={styles.emoteSymbol}
                style={{ opacity: e.unlocked ? 1 : 0.2 }}>
                {e.symbol}
              </span>
              <span className={styles.emoteName}
                style={{ color: e.unlocked ? '#0d2a46' : '#0d2a46' }}>
                {e.name}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
