import type { SocialListItem, SocialTab } from '../../lib/socialTypes';
import { RankBadgeImg } from '../RankBadgeImg/RankBadgeImg';
import styles from './SocialSheet.module.css';

interface SocialSheetProps {
  open: boolean;
  activeTab: SocialTab;
  onTabChange: (tab: SocialTab) => void;
  onClose: () => void;
  data: Record<SocialTab, SocialListItem[]>;
  accentColor: string;
}

export function SocialSheet({
  open,
  activeTab,
  onTabChange,
  onClose,
  data,
  accentColor,
}: SocialSheetProps) {
  if (!open) return null;

  return (
    <div className={styles.overlay}>
      <div className={styles.backdrop} onClick={onClose} />

      <div className={styles.sheet} style={{ borderColor: `${accentColor}40` }}>
        <div
          className={styles.accentLine}
          style={{ background: `linear-gradient(90deg,transparent,${accentColor},transparent)` }}
        />
        <div className={styles.handle} />

        <div className={styles.tabs} style={{ borderBottomColor: `${accentColor}20` }}>
          {(['followers', 'following', 'likes'] as SocialTab[]).map((tab) => (
            <div
              key={tab}
              className={`${styles.tab} ${activeTab === tab ? styles.tabActive : ''}`}
              style={activeTab === tab ? { color: accentColor, borderBottomColor: accentColor } : {}}
              onClick={() => onTabChange(tab)}
            >
              {tab}
            </div>
          ))}
          <div className={styles.closeBtn} onClick={onClose}>✕</div>
        </div>

        <div className={styles.list}>
          {(data[activeTab] ?? []).map((item, index) => (
            <div key={`${item.name}-${item.time}-${index}`} className={styles.listItem}>
              <RankBadgeImg rankKey={item.rankKey} size={32} glowIntensity={0.06} />
              <div className={styles.listInfo}>
                <div className={styles.listName}>{item.name}</div>
                <div className={styles.listNote}>{item.note}</div>
              </div>
              <div className={styles.listTime}>{item.time}</div>
            </div>
          ))}
          {(data[activeTab] ?? []).length === 0 && (
            <div className={styles.emptyState}>No {activeTab} yet</div>
          )}
        </div>
      </div>
    </div>
  );
}
