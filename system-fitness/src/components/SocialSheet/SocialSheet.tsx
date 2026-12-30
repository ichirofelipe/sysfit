import { Heart, UserPlus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Popup } from '../Popup/Popup';
import { PopupEmpty, PopupTabs } from '../Popup/PopupContent';
import type { SocialListItem, SocialTab } from '../../lib/socialTypes';
import { RankBadgeImg } from '../RankBadgeImg/RankBadgeImg';
import styles from './SocialSheet.module.css';

interface SocialSheetProps {
  open: boolean;
  activeTab: SocialTab;
  onTabChange: (tab: SocialTab) => void;
  onClose: () => void;
  data: Record<SocialTab, SocialListItem[]>;
}

const tabs = [
  { id: 'followers', label: 'Followers', icon: Users, hint: 'Hunters who follow you will appear here.' },
  { id: 'following', label: 'Following', icon: UserPlus, hint: 'Follow hunters in News to see them here.' },
  { id: 'likes', label: 'Likes', icon: Heart, hint: 'See who liked your posts.' },
] as const;

export function SocialSheet({ open, activeTab, onTabChange, onClose, data }: SocialSheetProps) {
  if (!open) return null;
  const items = data[activeTab] ?? [];
  const tab = tabs.find(entry => entry.id === activeTab)!;
  return (
    <Popup title="Connections" icon={<Users size={24} />} onClose={onClose}>
      <PopupTabs label="Connections" value={activeTab} options={tabs.map(({ id, label }) => ({ id, label }))} onChange={onTabChange} />
      {items.length ? (
        <ul className={styles.list} key={activeTab}>
          {items.map((item, index) => (
            <li key={item.userId + '-' + index}>
              <Link to={'/social/hunter/'+item.userId} onClick={onClose}
                state={{hunterName:item.name,rankKey:item.rankKey}}>
                <RankBadgeImg rankKey={item.rankKey} size={40} glowIntensity={0.16} />
                <div>
                  <strong>{item.name}</strong>
                  <p>{item.note}</p>
                </div>
                <small>{item.time}</small>
              </Link>
            </li>
          ))}
        </ul>
      ) : <PopupEmpty icon={tab.icon} title={'No ' + activeTab + ' yet'}>{tab.hint}</PopupEmpty>}
    </Popup>
  );
}
