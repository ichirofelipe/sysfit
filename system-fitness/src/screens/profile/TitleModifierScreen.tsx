import { LEVEL_TITLES } from '../../lib/levelRewards';
import { Subpage } from '../../components/Hub/Hub';
import { useState } from 'react';


import { readProgression, equipTitleModifier } from '../../services/sessionPersistence';
import styles from './TitleModifierScreen.module.css';

import { RANK_TITLES } from '../../services/supabaseProgression';

export function TitleModifierScreen() {

  const prog = readProgression();
  const unlocked = prog.unlockedTitleModifiers ?? [];
  const [equipped, setEquipped] = useState<string | null>(prog.equippedTitleModifier ?? null);

  const rankTitle = RANK_TITLES[prog.rank] ?? prog.rank;
  const displayTitle = equipped ? `${equipped} ${rankTitle}` : rankTitle;

  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const nextTitle = LEVEL_TITLES.find(t => t.level > prog.level && !unlocked.includes(t.name));

  async function handleSelect(mod: string) {
    if (saving) return;
    setSaving(true);
    setError('');
    const next = equipped === mod ? null : mod;
    try {
      await equipTitleModifier(next);
      setEquipped(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t save your title.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Subpage title="Title modifiers" back="/profile/titles">
      <div className={styles.preview}>
        <p className={styles.previewLabel}>Current title</p>
        <p className={styles.previewTitle}>{displayTitle}</p>
      </div>

      <p className={styles.title}>Unlocked modifiers</p>
      <p className={styles.subtitle}>Tap to equip or unequip a prefix</p>

      {nextTitle && <p className={styles.subtitle}>Next title · {nextTitle.name} at level {nextTitle.level}</p>}
      {error && <p role="alert">{error}</p>}
      {unlocked.length === 0 ? (
        <p className={styles.empty}>No title modifiers unlocked yet. Keep leveling up.</p>
      ) : (
        <div className={styles.list}>
          {unlocked.map(mod => (
            <button
              key={mod}
              className={styles.modItem}
              disabled={saving}
              aria-pressed={equipped === mod}
              onClick={() => handleSelect(mod)}
            >
              <span className={styles.modName}>{mod}</span>
              {equipped === mod && <span className={styles.equipped}>Equipped</span>}
            </button>
          ))}
        </div>
      )}
    </Subpage>
  );
}
