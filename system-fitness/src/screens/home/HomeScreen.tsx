import { useState, useEffect } from 'react';
import { Bell, Plus, RefreshCw } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Hub } from '../../components/Hub/Hub';
import { OrnateCard } from '../../components';
import { Popup } from '../../components/Popup/Popup';
import { readProgression } from '../../services/sessionPersistence';
import { useAssessment } from '../../services/hunterAssessment';
import { useInbox } from '../overlays/useInbox';
import { Inbox } from '../overlays/Inbox';
import { EventPopup } from './EventPopup';
import { PostList } from './PostList';
import { usePostPage } from './usePostPage';
import { PostComposer } from './PostComposer';
import styles from './HomeScreen.module.css';

type FeedFilter = 'following' | 'all' | 'events' | 'clan' | 'public';

const FEED_FILTERS: Array<{ id: FeedFilter; label: string }> = [
  { id: 'all', label: 'Latest' },
  { id: 'following', label: 'Following' },
  { id: 'clan', label: 'Clan' },
  { id: 'public', label: 'Hunters' },
  { id: 'events', label: 'Events' },
];

function buildEvents(recalibrationDue: boolean) {
  const events = [];

  if (recalibrationDue) {
    events.push({ id: 'ev-recal', type: 'SYSTEM UPDATE', accent: '#00b8ff', title: 'Hunter Assessment available', sub: 'Camera check', body: 'A rating is at least 30 days old. Retest it to keep your record current. Your hunter rank stays the same.', badge: 'DUE', badgeColor: '#00b8ff', art: '\u2B21' });
  }
  if (events.length === 0) {
    events.push({ id: 'ev-static', type: 'SYSTEM UPDATE', accent: '#00b8ff', title: 'Arena challenges', sub: 'Daily and weekly trials', body: 'Clear a camera-checked trial to earn Gold and Tokens. Share your results to join the monthly standings.', badge: 'NEW', badgeColor: '#00ff88', art: '\u2B21' });
  }
  return events;
}

export function HomeScreen() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [postOpen, setPostOpen] = useState(!!state?.draft);
  useEffect(()=>{
    if(state?.draft)navigate('/feed',{replace:true,state:null});
  },[state,navigate]);
  const [notifOpen, setNotifOpen] = useState(false);
  const inbox = useInbox();
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const showEvents = feedFilter === 'events';
  const feed = usePostPage(feedFilter);
  const canJoinClan = readProgression().rank !== 'E';
  const write = () => setPostOpen(true);
  return (
    <Hub onNotifications={()=>setNotifOpen(true)} unread={inbox.items?.some(n=>!n.read)}>
      <div className={styles.screen} data-user={feed.userId}>
        <div className={styles.feedHeader}>
          <h1 className={styles.feedTitle}>News</h1>
          <button className={styles.refresh} type="button" aria-label="Refresh posts" disabled={showEvents || feed.status==='loading'} onClick={feed.refresh}><RefreshCw size={17}/></button>
          <Link className={styles.clansLink} to="/profile?tab=posts">My posts</Link>
          {canJoinClan && <Link className={styles.clansLink} to="/social/clans">Clans</Link>}
          <button className={styles.postBtn} type="button" onClick={write}>
            <Plus size={18} aria-hidden/>Post
          </button>
        </div>
        <div className={styles.filterRow} aria-label="Feed filters">
          {FEED_FILTERS.filter(filter=>canJoinClan || filter.id!=='clan').map((filter) => {
            const active = feedFilter === filter.id;
            return (
              <button
                key={filter.id}
                className={`${styles.filterPill} ${active ? styles.filterPillActive : ''}`}
                onClick={() => setFeedFilter(filter.id)}
                aria-pressed={active}
                type="button"
              >
                {filter.label}
              </button>
            );
          })}
        </div>
        {showEvents ? <NewsEvents/> : <PostList key={feed.key} feed={feed} onWrite={write}/>}
        <PostComposer open={postOpen} draft={state?.draft} achievement={state?.achievement}
          close={()=>setPostOpen(false)} onPublished={post=>{
            if(feedFilter==='all')feed.prepend(post);
            else setFeedFilter('all');
          }}/>
        {notifOpen && (
          <Popup title="Notifications" icon={<Bell/>} onClose={()=>setNotifOpen(false)}>
            <Inbox inbox={inbox}/>
          </Popup>
        )}
      </div>
    </Hub>
  );
}

function NewsEvents() {
  const [selectedEvent, setSelectedEvent] = useState<ReturnType<typeof buildEvents>[number] | null>(null);
  const progression = readProgression();
  const [openedAt] = useState(Date.now);
  const {data:assessment}=useAssessment();
  const recalibrationDue=assessment?.records
    ? Object.values(assessment.records).some(r=>Date.parse(assessment.serverTime)-Date.parse(r.finished)>=30*86400000)
    : !!progression.lastCalibrationDate && openedAt-new Date(progression.lastCalibrationDate).getTime()>=30*86400000;
  const events = buildEvents(recalibrationDue);
  return <>
    <div className={styles.feedSectionLabel} style={{ color: 'var(--sky)' }}>Events &amp; Updates</div>
    {events.map((ev) => (
      <div
        key={ev.id}
        className={styles.eventCardTap}
        onClick={() => {
          setSelectedEvent(ev);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setSelectedEvent(ev);
          }
        }}
        role="button"
        tabIndex={0}
      >
        <OrnateCard accent={ev.accent} style={{ marginBottom: 14, cursor: 'pointer' }}>
          <div className={styles.eventRow}>
            <div className={styles.eventIcon} style={{ background: `${ev.accent}18`, border: `0.5px solid ${ev.accent}50`, color: ev.accent }}>
              {<img src={ev.id==='ev-static'?'/arena/icon-1.webp':ev.id==='ev-recal'?'/arena/icon-15.webp':'/arena/icon-14.webp'} width="38" alt=""/>}
            </div>
            <div className={styles.eventBody}>
              <div className={styles.eventMeta}>
                <span className={styles.eventType} style={{ color: ev.accent }}>{ev.type}</span>
                <span className={styles.eventBadge} style={{ background: `${ev.badgeColor}25`, border: `0.5px solid ${ev.badgeColor}`, color: ev.badgeColor }}>{ev.badge}</span>
                <span style={{ marginLeft: 'auto', fontSize: 14, color: `${ev.accent}80` }}>{'\u203A'}</span>
              </div>
              <div className={styles.eventTitle}>{ev.title}</div>
              <div className={styles.eventSub} style={{ color: ev.accent }}>{ev.sub}</div>
              <div className={styles.eventDesc}>{ev.body}</div>
            </div>
          </div>
        </OrnateCard>
      </div>
    ))}
    {selectedEvent && <EventPopup event={selectedEvent} onClose={() => setSelectedEvent(null)} />}
  </>;
}
