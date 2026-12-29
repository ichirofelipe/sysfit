import { Subpage } from '../../components/Hub/Hub';
import a from '../arena/Arena.module.css';
import { useNavigate } from 'react-router-dom';

import { readProgression } from '../../services/sessionPersistence';
import { RANK_TITLES } from '../../services/supabaseProgression';
import styles from './TitlesEmotesScreen.module.css';

export function TitlesEmotesScreen() {
  const navigate = useNavigate();
  const player = readProgression();
  return (
    <Subpage title="Titles and emotes" back="/settings">
      <div className={a.card}>
        <p className={styles.panelLabel}>Equipped title</p>
        <div className={styles.equippedRow}>
          <span className={styles.equippedName}>
            {[player.equippedTitleModifier, RANK_TITLES[player.rank]].filter(Boolean).join(' ')}
          </span>
          <button className={a.secondary} onClick={() => navigate('/profile/title-modifiers')}>
            Modifiers ({player.unlockedTitleModifiers.length})
          </button>
        </div>
      </div>
      <p>Owned emotes are available in chat. Chat unlocks at Rank D.</p>
      <button className={a.action} onClick={() => navigate('/store?tab=emotes')}>Browse chat emotes</button>
    </Subpage>
  );
}
