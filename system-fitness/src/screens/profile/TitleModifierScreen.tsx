import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, ScanLines } from '../../components';
import { readProgression, equipTitleModifier } from '../../services/sessionPersistence';
import styles from './TitleModifierScreen.module.css';

const RANK_TITLES: Record<string, string> = {
  E: 'Unranked',
  D: 'Initiate',
  C: 'Operator',
  B: 'Specialist',
  A: 'Commander',
  S: 'Architect',
  SS: 'Transcendent',
  SSS: 'Mythic',
  Monarch: 'Monarch',
};

export function TitleModifierScreen() {
  const navigate = useNavigate();
  const prog = readProgression();
  const unlocked = prog.unlockedTitleModifiers ?? [];
  const [equipped, setEquipped] = useState<string | null>(prog.equippedTitleModifier ?? null);

  const rankTitle = RANK_TITLES[prog.rank] ?? prog.rank;
  const displayTitle = equipped ? `${equipped} ${rankTitle}` : rankTitle;

  function handleSelect(mod: string) {
    const next = equipped === mod ? null : mod;
    setEquipped(next);
    equipTitleModifier(next);
  }

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#7ec8e8" />
      <div className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>←</button>
        <p className={styles.sysTag}>// TITLE MODIFIERS</p>
      </div>

      <div className={styles.preview}>
        <p className={styles.previewLabel}>Current title</p>
        <p className={styles.previewTitle}>{displayTitle}</p>
      </div>

      <p className={styles.title}>Unlocked modifiers</p>
      <p className={styles.subtitle}>Tap to equip or unequip a prefix</p>

      {unlocked.length === 0 ? (
        <p className={styles.empty}>No title modifiers unlocked yet. Keep leveling up.</p>
      ) : (
        <div className={styles.list}>
          {unlocked.map(mod => (
            <button
              key={mod}
              className={styles.modItem}
              data-active={equipped === mod}
              onClick={() => handleSelect(mod)}
            >
              <span className={styles.modName}>{mod}</span>
              {equipped === mod && <span className={styles.equipped}>Equipped</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
