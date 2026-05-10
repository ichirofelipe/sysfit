import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, HunterIdentityBadge, OrnateCard, ScanLines, CornerBrackets } from '../../components';
import type { Rank, SystemNotification } from '../../domain/types';
import { getRankTheme } from '../../lib/rankColors';
import {
  readProgression,
  type PersistedFeedComment,
  type PersistedFeedPost,
} from '../../services/sessionPersistence';
import {
  appendSupabaseFeedComment,
  appendSupabaseFeedPost,
  readSupabaseFeedComments,
  readSupabaseFeedLikeState,
  readSupabaseFeedPosts,
  toggleSupabaseFeedLike,
} from '../../services/supabaseFeed';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './HomeScreen.module.css';

interface FeedPostItem {
  id: string;
  userId?: string;
  hunter: string;
  rankKey: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  time: string;
  content: string;
  likes: number;
  comments: number;
  isClan: boolean;
}

interface FeedCommentView {
  id: string;
  postId: string;
  userId?: string;
  hunter: string;
  rankKey: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  time: string;
  text: string;
}

type FeedFilter = 'all' | 'events' | 'clan' | 'public' | 'mine';

const FEED_FILTERS: Array<{ id: FeedFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'events', label: 'Events' },
  { id: 'clan', label: 'Clan' },
  { id: 'public', label: 'Hunters' },
  { id: 'mine', label: 'Mine' },
];

function buildEvents(rank: Rank, examEligible: boolean, daysOffline: number, recalibrationDue: boolean) {
  const events = [];
  if (examEligible) {
    events.push({ id: 'ev-exam', type: 'EXAM WINDOW', accent: '#ffc040', title: `Rank ${rank} Exam Available`, sub: 'All stat thresholds met', body: 'Your exam is now unlocked. Navigate to Missions -> Exam to attempt promotion.', badge: 'READY', badgeColor: '#00ff88', art: '\u25B2' });
  }
  if (daysOffline >= 3) {
    events.push({ id: 'ev-return', type: 'SYSTEM ALERT', accent: '#ff7a20', title: 'Return Protocol Active', sub: `${daysOffline} days offline`, body: 'Your streak has been placed in protected state. Complete a session to restore full XP rate.', badge: 'ACTIVE', badgeColor: '#ff7a20', art: '\u26A0' });
  }
  if (recalibrationDue) {
    events.push({ id: 'ev-recal', type: 'SYSTEM UPDATE', accent: '#00b8ff', title: '30-Day Assessment Due', sub: 'Monthly stat calibration', body: 'Your performance window is ready for reassessment. Run the calibration to update your stat baseline.', badge: 'DUE', badgeColor: '#00b8ff', art: '\u2B21' });
  }
  if (events.length === 0) {
    events.push({ id: 'ev-static', type: 'SYSTEM UPDATE', accent: '#00b8ff', title: 'Focus Selector Active', sub: 'Unlocked at Rank C', body: 'Select your session archetype before each mission. Upper body, lower body, cardio, and more.', badge: 'NEW', badgeColor: '#00ff88', art: '\u2B21' });
  }
  return events;
}

const STATIC_POSTS: FeedPostItem[] = [
  { id: 'p1', hunter: 'Zara Voss', rankKey: 'B', time: '18 min ago', content: 'Just hit 80 on all core stats. B->A exam is unlocked. Iron Republic clan is pushing hard this week.', likes: 24, comments: 2, isClan: false },
  { id: 'p2', hunter: 'Iron Republic', rankKey: 'C', time: '1h ago', content: 'Clan Weekly: 4/5 members completed strength sessions. One more and we hit the weekly goal.', likes: 12, comments: 1, isClan: true },
  { id: 'p3', hunter: 'Mira Sol', rankKey: 'A', time: '3h ago', content: 'Ghost Step III just unlocked after my 10th night session. Worth grinding.', likes: 61, comments: 3, isClan: false },
];

const STATIC_POST_COMMENTS: Record<string, FeedCommentView[]> = {
  p1: [
    { id: 'c1', postId: 'p1', hunter: 'Kael', rankKey: 'D', time: '10m ago', text: "Let's go! Iron Republic represents." },
    { id: 'c2', postId: 'p1', hunter: 'Mira Sol', rankKey: 'A', time: '15m ago', text: 'B->A is a big jump. Good luck on the exam.' },
  ],
  p2: [{ id: 'c3', postId: 'p2', hunter: 'Zara Voss', rankKey: 'B', time: '45m ago', text: 'Done - logged mine this morning.' }],
  p3: [
    { id: 'c4', postId: 'p3', hunter: 'Kael', rankKey: 'D', time: '2h ago', text: "What message did you get? I've never seen that." },
    { id: 'c5', postId: 'p3', hunter: 'Hunter_V9', rankKey: 'C', time: '2h ago', text: 'Ghost Step III is insane, congrats.' },
    { id: 'c6', postId: 'p3', hunter: 'Zara Voss', rankKey: 'B', time: '3h ago', text: 'Night sessions unlock different things. I noticed this too.' },
  ],
};

const SHOW_DEMO_FEED = import.meta.env.DEV && import.meta.env.VITE_SYSFIT_DEMO_FEED === 'true';

const notifTitle = (n: SystemNotification) => n.title ?? `${n.type.charAt(0).toUpperCase()}${n.type.slice(1)} update`;
const notifSub = (n: SystemNotification) => n.sub ?? n.message;
function notifIcon(n: SystemNotification) {
  if (n.icon) return n.icon;
  if (n.type === 'skill') return '\u2B21';
  if (n.type === 'rank') return '\u25B2';
  if (n.type === 'badge' || n.type === 'achievement') return '\u25C8';
  if (n.type === 'fatigue') return '\u26A0';
  return '\u25A0';
}
function notifTypeLabel(n: SystemNotification) {
  if (n.type === 'skill') return 'Skill unlock';
  if (n.type === 'rank') return 'Rank update';
  if (n.type === 'badge') return 'Achievement';
  return n.type;
}

export function HomeScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const userId = currentUser?.id ?? 'guest';
  const currentUserName = currentUser?.name?.trim() || 'Anonymous Hunter';
  const currentUserAvatarUrl = currentUser?.avatarUrl;
  const currentUserDisplayMode = currentUser?.displayMode;
  const [postOpen, setPostOpen] = useState(false);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [composerText, setComposerText] = useState('');
  const [feedPosts, setFeedPosts] = useState<PersistedFeedPost[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState<SystemNotification | null>(null);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [selectedPost, setSelectedPost] = useState<FeedPostItem | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [persistedComments, setPersistedComments] = useState<PersistedFeedComment[]>([]);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [deletedPosts, setDeletedPosts] = useState<Set<string>>(new Set());
  const [deletedComments, setDeletedComments] = useState<Set<string>>(new Set());
  const [postMenuFor, setPostMenuFor] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<ReturnType<typeof buildEvents>[number] | null>(null);

  const progression = readProgression();
  const rank = progression.rank as Rank;
  const theme = getRankTheme(rank);
  const color = theme.c;
  const isLocked = rank === 'E';
  const daysOffline = progression.lastSessionDate ? Math.floor((Date.now() - new Date(progression.lastSessionDate).getTime()) / 86400000) : 0;
  const recalibrationDue = progression.lastCalibrationDate ? Math.floor((Date.now() - new Date(progression.lastCalibrationDate).getTime()) / 86400000) >= 30 : false;
  const events = buildEvents(rank, false, daysOffline, recalibrationDue);
  const allPosts: FeedPostItem[] = SHOW_DEMO_FEED ? [...feedPosts, ...STATIC_POSTS] : feedPosts;
  const filteredPosts = allPosts.filter((post) => {
    if (deletedPosts.has(post.id)) return false;
    if (feedFilter === 'clan') return post.isClan;
    if (feedFilter === 'public') return !post.isClan && post.userId !== userId;
    if (feedFilter === 'mine') return post.userId === userId;
    return true;
  });
  const showEvents = feedFilter === 'all' || feedFilter === 'events';
  const showPosts = feedFilter === 'all' || feedFilter === 'clan' || feedFilter === 'public' || feedFilter === 'mine';
  const postSectionLabel =
    feedFilter === 'clan' ? 'Clan Posts' :
    feedFilter === 'public' ? 'Public Hunter Posts' :
    feedFilter === 'mine' ? 'My Posts' :
    'Clan & Hunter Posts';

  useEffect(() => {
    let cancelled = false;

    async function loadHomeData() {
      try {
        const [nextPosts, nextComments, nextNotifications] = await Promise.all([
          readSupabaseFeedPosts(userId),
          readSupabaseFeedComments(userId),
          services.systemOverlay.getNotifications(userId),
        ]);
        let nextLiked: Record<string, boolean> = {};
        try {
          nextLiked = await readSupabaseFeedLikeState(userId, nextPosts.map((post) => post.id));
        } catch {
          nextLiked = {};
        }
        if (cancelled) return;
        setFeedPosts(nextPosts);
        setPersistedComments(nextComments);
        setNotifications(nextNotifications);
        setLiked(nextLiked);
      } catch {
        if (cancelled) return;
        setFeedPosts([]);
        setPersistedComments([]);
        setNotifications([]);
      }
    }

    void loadHomeData();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const commentMap = allPosts.reduce<Record<string, FeedCommentView[]>>((map, post) => {
    map[post.id] = [
      ...(SHOW_DEMO_FEED ? STATIC_POST_COMMENTS[post.id] ?? [] : []),
      ...persistedComments.filter((comment) => comment.postId === post.id).map((comment) => ({
        id: comment.id,
        postId: comment.postId,
        userId: comment.userId,
        hunter: comment.hunter,
        rankKey: comment.rankKey,
        avatarUrl: comment.avatarUrl,
        displayMode: comment.displayMode,
        time: comment.time,
        text: comment.text,
      })),
    ];
    return map;
  }, {});

  function openHunterProfile(event: React.MouseEvent | React.KeyboardEvent, profileId: string, rankKey: Rank, hunterName: string) {
    event.stopPropagation();
    navigate(`/social/hunter/${profileId}`, {
      state: { rankKey, hunterName },
    });
  }

  function handleSigilKeyDown(
    event: React.KeyboardEvent,
    profileId: string,
    rankKey: Rank,
    hunterName: string,
  ) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openHunterProfile(event, profileId, rankKey, hunterName);
    }
  }

  async function toggleLike(id: string) {
    const isPersistedPost = feedPosts.some((post) => post.id === id);
    const nextLocalLiked = !liked[id];

    setLiked((prev) => ({ ...prev, [id]: nextLocalLiked }));
    setFeedPosts((prev) => prev.map((post) => (
      post.id === id
        ? { ...post, likes: Math.max(0, post.likes + (nextLocalLiked ? 1 : -1)) }
        : post
    )));
    setSelectedPost((prev) => (
      prev?.id === id
        ? { ...prev, likes: Math.max(0, prev.likes + (nextLocalLiked ? 1 : -1)) }
        : prev
    ));

    if (!isPersistedPost) return;

    try {
      const result = await toggleSupabaseFeedLike(userId, id);
      setLiked((prev) => ({ ...prev, [id]: result.liked }));
      setFeedPosts((prev) => prev.map((post) => (
        post.id === id ? { ...post, likes: result.likes } : post
      )));
      setSelectedPost((prev) => (
        prev?.id === id ? { ...prev, likes: result.likes } : prev
      ));
    } catch {
      setLiked((prev) => ({ ...prev, [id]: !nextLocalLiked }));
      setFeedPosts((prev) => prev.map((post) => (
        post.id === id
          ? { ...post, likes: Math.max(0, post.likes + (nextLocalLiked ? -1 : 1)) }
          : post
      )));
      setSelectedPost((prev) => (
        prev?.id === id
          ? { ...prev, likes: Math.max(0, prev.likes + (nextLocalLiked ? -1 : 1)) }
          : prev
      ));
    }
  }
  async function dismissNotif(id: string) {
    const previous = notifications;
    setNotifications((prev) => prev.filter((notification) => notification.id !== id));
    try {
      await services.systemOverlay.dismissNotification(userId, id);
    } catch {
      setNotifications(previous);
    }
  }
  async function clearAllNotifications() {
    const previous = notifications;
    setNotifications([]);
    try {
      await services.systemOverlay.clearNotifications(userId);
    } catch {
      setNotifications(previous);
    }
  }
  async function openNotification(notification: SystemNotification) {
    setSelectedNotif((prev) => (prev?.id === notification.id ? { ...prev, read: true } : { ...notification, read: true }));
    setNotifications((prev) => prev.map((entry) => (entry.id === notification.id ? { ...entry, read: true } : entry)));
    if (notification.read) return;
    try {
      await services.systemOverlay.markNotificationRead(userId, notification.id);
    } catch {
      setNotifications((prev) => prev.map((entry) => (entry.id === notification.id ? { ...entry, read: false } : entry)));
      setSelectedNotif((prev) => (prev?.id === notification.id ? { ...prev, read: false } : prev));
    }
  }
  async function handleSubmitPost() {
    const trimmed = composerText.trim();
    if (!trimmed) return;
    try {
      const nextPost = await appendSupabaseFeedPost(userId, {
        hunter: currentUserName,
        rankKey: rank,
        avatarUrl: currentUserAvatarUrl,
        displayMode: currentUserDisplayMode,
        content: trimmed,
        likes: 0,
        comments: 0,
        isClan: false,
      });
      setFeedPosts((prev) => [nextPost, ...prev]);
      setComposerText('');
      setPostOpen(false);
    } catch {
      // Ignore post failures for now and keep the composer open.
    }
  }
  async function handleAddComment() {
    const trimmed = commentInput.trim();
    if (!selectedPost || !trimmed) return;
    try {
      const nextComment = await appendSupabaseFeedComment(userId, {
        postId: selectedPost.id,
        hunter: currentUserName,
        rankKey: rank,
        avatarUrl: currentUserAvatarUrl,
        displayMode: currentUserDisplayMode,
        text: trimmed,
      });
      setPersistedComments((prev) => [...prev, nextComment]);
      setCommentInput('');
    } catch {
      // Ignore comment failures for now and leave the text in place.
    }
  }
  function deletePost(id: string) {
    setDeletedPosts((prev) => new Set([...prev, id]));
    setPostMenuFor(null);
    setSelectedPost(null);
  }
  function deleteComment(commentId: string) {
    setDeletedComments((prev) => new Set([...prev, commentId]));
  }

  if (isLocked) {
    return (
      <AppShell bottomNav={<BottomNav rankColor={color} />}>
        <div className={styles.screen} style={{ background: theme.bg }} data-user={userId}>
          <ScanLines opacity={0.006} />
          <CornerBrackets color={theme.border} />
          <div className={styles.lockedBody}>
            <svg width="60" height="60" viewBox="0 0 60 60" style={{ marginBottom: 18, opacity: 0.4 }}>
              <polygon points="30,2 56,17 56,43 30,58 4,43 4,17" fill="none" stroke={color} strokeWidth="1" />
              <rect x="22" y="28" width="16" height="14" rx="2" stroke={color} strokeWidth="1.5" fill="none" />
              <path d="M24 28 Q24 20 30 20 Q36 20 36 28" stroke={color} strokeWidth="1.5" fill="none" />
            </svg>
            <div className={styles.lockedTitle} style={{ color }}>INFO SYSTEM LOCKED</div>
            <div className={styles.lockedSub}>Reach <span style={{ color: '#3a9aff', fontWeight: 700 }}>Rank D</span> to unlock the hunter info system - clan posts, events, announcements, and the ability to post updates.</div>
            <div className={styles.lockedRankChip} style={{ color, borderColor: `${color}30` }}>CURRENT RANK: E</div>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell bottomNav={<BottomNav rankColor={color} />}>
      <div className={styles.screen} style={{ background: theme.bg }} data-user={userId}>
        <div className={styles.radialGlow} style={{ background: `radial-gradient(ellipse 80% 50% at 50% -5%, ${theme.glow} 0%, transparent 60%)` }} />
        <ScanLines opacity={0.01} />
        <div className={styles.feedHeader} style={{ borderBottomColor: `${color}25` }}>
          <div>
            <div className={styles.feedSysTag} style={{ color }}>{'\u25A0'} INFO SYSTEM</div>
            <div className={styles.feedTitle}>Hunter Feed</div>
          </div>
          <div className={styles.feedHeaderActions}>
            <button
              className={styles.bellBtn}
              style={{ border: `0.5px solid ${color}50`, background: `${color}15` }}
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setSelectedNotif(null);
                setPostOpen(false);
                setSelectedPost(null);
              }}
              type="button"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M8 2 Q12 2 12 7 L12 11 L14 13 L2 13 L4 11 L4 7 Q4 2 8 2Z" stroke={color} strokeWidth="1.2" fill="none" />
                <path d="M6 13 Q6 15 8 15 Q10 15 10 13" stroke={color} strokeWidth="1.2" />
              </svg>
              {notifications.length > 0 && <div className={styles.bellDot} />}
            </button>
            <button
              className={styles.postBtn}
              style={{ background: `linear-gradient(135deg, ${color}dd, ${color}99)`, boxShadow: `0 0 14px ${color}40` }}
              onClick={() => {
                setNotifOpen(false);
                setSelectedNotif(null);
                setSelectedPost(null);
                setPostOpen(true);
              }}
              type="button"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <line x1="6" y1="1" x2="6" y2="11" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
                <line x1="1" y1="6" x2="11" y2="6" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              POST
            </button>
          </div>
        </div>

        <div className={styles.feedScroll}>
          <div className={styles.filterRow} aria-label="Feed filters">
            {FEED_FILTERS.map((filter) => {
              const active = feedFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  className={`${styles.filterPill} ${active ? styles.filterPillActive : ''}`}
                  onClick={() => setFeedFilter(filter.id)}
                  style={active
                    ? {
                      background: `linear-gradient(135deg, ${color}cc, ${color}77)`,
                      color: '#fff',
                      boxShadow: `0 0 14px ${color}55`,
                      border: `0.5px solid ${color}`,
                    }
                    : {
                      background: `${color}10`,
                      color: `${color}aa`,
                      border: `0.5px solid ${color}40`,
                    }}
                  type="button"
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          {showEvents && (
            <>
              <div className={styles.feedSectionLabel} style={{ color }}>
                <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Events &amp; Updates
              </div>
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className={styles.eventCardTap}
                  onClick={() => {
                    setNotifOpen(false);
                    setSelectedNotif(null);
                    setSelectedPost(null);
                    setPostOpen(false);
                    setSelectedEvent(ev);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setNotifOpen(false);
                      setSelectedNotif(null);
                      setSelectedPost(null);
                      setPostOpen(false);
                      setSelectedEvent(ev);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <OrnateCard accent={ev.accent} style={{ marginBottom: 14, cursor: 'pointer' }}>
                    <div className={styles.eventRow}>
                      <div className={styles.eventIcon} style={{ background: `${ev.accent}18`, border: `0.5px solid ${ev.accent}50`, color: ev.accent }}>
                        {ev.art}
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
            </>
          )}

          {showPosts && (
            <div className={styles.feedSectionLabel} style={{ color, marginTop: showEvents ? 4 : 0 }}>
              <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> {postSectionLabel}
            </div>
          )}
          {showPosts && filteredPosts.map((post) => {
            const pr = getRankTheme(post.rankKey);
            const rawComments = commentMap[post.id] ?? [];
            const comments = rawComments.filter((comment) => !deletedComments.has(comment.id));
            const commentCount = rawComments.length > 0 ? comments.length : post.comments;
            const isOwnPost = post.userId === userId;
            const postTypeLabel = isOwnPost ? 'YOU' : post.isClan ? 'CLAN' : 'HUNTER';
            const postTypeColor = isOwnPost ? '#ffc040' : post.isClan ? pr.c : color;
            return (
              <div
                key={post.id}
                className={styles.postCardTap}
                onClick={() => {
                  setNotifOpen(false);
                  setSelectedNotif(null);
                  setSelectedPost(post);
                  setCommentInput('');
                  setPostMenuFor(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setNotifOpen(false);
                    setSelectedNotif(null);
                    setSelectedPost(post);
                    setCommentInput('');
                    setPostMenuFor(null);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <OrnateCard accent={pr.c} style={{ marginBottom: 14, position: 'relative' }}>
                  <div className={styles.postHeader}>
                    <div
                      className={styles.postSigil}
                      onClick={(event) => openHunterProfile(event, post.userId ?? post.id, post.rankKey, post.hunter)}
                      onKeyDown={(event) => handleSigilKeyDown(event, post.userId ?? post.id, post.rankKey, post.hunter)}
                      role="button"
                      tabIndex={0}
                      aria-label={`View ${post.hunter}'s profile`}
                    >
                      <HunterIdentityBadge
                        rank={post.rankKey}
                        avatarUrl={post.avatarUrl}
                        displayMode={post.displayMode}
                        size={34}
                        animated={false}
                        alt={`${post.hunter} avatar`}
                      />
                    </div>
                    <div className={styles.postMeta}>
                      <div className={styles.postNameRow}>
                        <span className={styles.postHunterName}>{post.hunter}</span>
                        <span
                          className={styles.postTypeTag}
                          style={{ color: postTypeColor, borderColor: `${postTypeColor}50` }}
                        >
                          {postTypeLabel}
                        </span>
                      </div>
                      <div className={styles.postTime}>{post.time}</div>
                    </div>
                    {isOwnPost && (
                      <button
                        className={styles.postMenuTrigger}
                        onClick={(event) => {
                          event.stopPropagation();
                          setPostMenuFor(postMenuFor === post.id ? null : post.id);
                        }}
                        type="button"
                        aria-label="Open post menu"
                      >
                        {'\u22EF'}
                      </button>
                    )}
                  </div>
                  {postMenuFor === post.id && (
                    <div className={styles.postDeleteMenu} onClick={(event) => event.stopPropagation()}>
                      <button className={styles.postDeleteBtn} onClick={() => deletePost(post.id)} type="button">
                        <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                          <path d="M2 3 L9 3 M4 3 V2 H7 V3 M3 3 L3.5 9 H7.5 L8 3" stroke="#ff3a5c" strokeWidth="1.1" fill="none" />
                        </svg>
                        Delete post
                      </button>
                    </div>
                  )}
                  <div className={styles.postContent}>{post.content}</div>
                  <div className={styles.postFooter} style={{ borderTopColor: `${pr.c}20` }}>
                    <button className={styles.postAction} onClick={(event) => { event.stopPropagation(); void toggleLike(post.id); }} type="button">
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path d="M7 12 Q2 9 2 5.5 A3 3 0 0 1 7 4 A3 3 0 0 1 12 5.5 Q12 9 7 12Z" stroke={liked[post.id] ? '#ff3a5c' : 'var(--color-accent-br)'} strokeWidth="1.2" fill={liked[post.id] ? '#ff3a5c50' : 'none'} />
                      </svg>
                      <span style={{ color: liked[post.id] ? '#ff3a5c' : 'var(--color-accent-br)' }}>{post.likes}</span>
                    </button>
                    <button className={styles.postAction} onClick={(event) => { event.stopPropagation(); setSelectedPost(post); setCommentInput(''); }} type="button">
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path d="M2 2 L12 2 L12 9 L7 9 L4 12 L4 9 L2 9 Z" stroke="var(--color-accent-br)" strokeWidth="1.2" fill="none" />
                      </svg>
                      <span>{commentCount}</span>
                    </button>
                  </div>
                </OrnateCard>
              </div>
            );
          })}
          <div style={{ height: 12 }} />
        </div>

        {postOpen && (
          <div className={styles.composerOverlay}>
            <div className={styles.composerScrim} onClick={() => setPostOpen(false)} />
            <div className={styles.composerSheet} style={{ border: `0.5px solid ${color}50`, borderBottom: 'none' }}>
              <div style={{ height: 1, background: `linear-gradient(90deg, transparent, ${color}, transparent)`, borderRadius: '16px 16px 0 0' }} />
              <div className={styles.composerHandle} />
              <div className={styles.composerSysTag} style={{ color }}>{'\u25A0'} Post to feed</div>
              <div className={styles.composerField} style={{ border: `0.5px solid ${color}40` }}>
                <textarea
                  className={styles.composerTextarea}
                  value={composerText}
                  onChange={(event) => setComposerText(event.target.value)}
                  placeholder="Share a session result, achievement, or message to your clan and friends..."
                  autoFocus
                  rows={4}
                />
              </div>
              <div className={styles.composerActions}>
                <button className={styles.composerCancel} style={{ border: '0.5px solid var(--color-b1)' }} onClick={() => setPostOpen(false)} type="button">Cancel</button>
                <button
                  className={styles.composerPost}
                  style={{ background: `linear-gradient(135deg, ${color}dd, ${color}88)`, boxShadow: `0 0 16px ${color}40` }}
                  type="button"
                  onClick={() => { void handleSubmitPost(); }}
                  disabled={!composerText.trim()}
                >
                  Post
                </button>
              </div>
            </div>
          </div>
        )}

        {selectedPost && (
          <div className={styles.postDetailOverlay}>
            <div className={styles.postDetailScrim} onClick={() => setSelectedPost(null)} />
            <div className={styles.postDetailPanel} style={{ borderColor: `${getRankTheme(selectedPost.rankKey).c}40` }}>
              <div className={styles.postDetailHeader} style={{ borderBottomColor: `${getRankTheme(selectedPost.rankKey).c}20` }}>
                <div className={styles.postDetailHandle} />
                <button className={styles.postDetailClose} onClick={() => setSelectedPost(null)} type="button">x</button>
              </div>
              <div className={styles.postDetailBody}>
                <div className={styles.postHeader}>
                  <div
                    className={styles.postSigil}
                    onClick={(event) => openHunterProfile(event, selectedPost.userId ?? selectedPost.id, selectedPost.rankKey, selectedPost.hunter)}
                    onKeyDown={(event) => handleSigilKeyDown(event, selectedPost.userId ?? selectedPost.id, selectedPost.rankKey, selectedPost.hunter)}
                    role="button"
                    tabIndex={0}
                    aria-label={`View ${selectedPost.hunter}'s profile`}
                  >
                    <HunterIdentityBadge
                      rank={selectedPost.rankKey}
                      avatarUrl={selectedPost.avatarUrl}
                      displayMode={selectedPost.displayMode}
                      size={34}
                      animated={false}
                      alt={`${selectedPost.hunter} avatar`}
                    />
                  </div>
                  <div className={styles.postMeta}>
                    <div className={styles.postNameRow}>
                      <span className={styles.postHunterName}>{selectedPost.hunter}</span>
                      {selectedPost.isClan && <span className={styles.clanBadge} style={{ color: getRankTheme(selectedPost.rankKey).c, borderColor: `${getRankTheme(selectedPost.rankKey).c}50` }}>CLAN</span>}
                    </div>
                    <div className={styles.postTime}>{selectedPost.time}</div>
                  </div>
                </div>
                <div className={styles.postDetailContent}>{selectedPost.content}</div>
                <div className={styles.postDetailStats} style={{ borderTopColor: `${getRankTheme(selectedPost.rankKey).c}20`, borderBottomColor: `${getRankTheme(selectedPost.rankKey).c}20` }}>
                  <div className={styles.postAction}>
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path d="M7 12 Q2 9 2 5.5 A3 3 0 0 1 7 4 A3 3 0 0 1 12 5.5 Q12 9 7 12Z" stroke={liked[selectedPost.id] ? '#ff3a5c' : 'var(--color-accent-br)'} strokeWidth="1.2" fill={liked[selectedPost.id] ? '#ff3a5c50' : 'none'} />
                    </svg>
                    <span style={{ color: liked[selectedPost.id] ? '#ff3a5c' : 'var(--color-accent-br)' }}>{selectedPost.likes} likes</span>
                  </div>
                  <div className={styles.postAction}>
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path d="M2 2 L12 2 L12 9 L7 9 L4 12 L4 9 L2 9 Z" stroke="var(--color-accent-br)" strokeWidth="1.2" fill="none" />
                    </svg>
                    <span>{(commentMap[selectedPost.id] ?? []).filter((comment) => !deletedComments.has(comment.id)).length} comments</span>
                  </div>
                </div>
                <div className={styles.commentSectionTag} style={{ color: getRankTheme(selectedPost.rankKey).c }}>
                  <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Discussion
                </div>
                <div className={styles.commentList}>
                  {(commentMap[selectedPost.id] ?? [])
                    .filter((comment) => !deletedComments.has(comment.id))
                    .map((comment) => {
                    return (
                      <div key={comment.id} className={styles.commentRow}>
                        <div
                          className={styles.commentSigilButton}
                        onClick={(event) => openHunterProfile(event, comment.userId ?? comment.id, comment.rankKey, comment.hunter)}
                        onKeyDown={(event) => handleSigilKeyDown(event, comment.userId ?? comment.id, comment.rankKey, comment.hunter)}
                          role="button"
                          tabIndex={0}
                          aria-label={`View ${comment.hunter}'s profile`}
                        >
                          <HunterIdentityBadge
                            rank={comment.rankKey}
                            avatarUrl={comment.avatarUrl}
                            displayMode={comment.displayMode}
                            size={28}
                            animated={false}
                            alt={`${comment.hunter} avatar`}
                          />
                        </div>
                        <div className={styles.commentBody}>
                          <div className={styles.commentMeta}>
                            <span className={styles.commentHunter}>{comment.hunter}</span>
                            <span className={styles.commentTime}>{comment.time}</span>
                            {comment.userId === userId && (
                              <button
                                className={styles.deleteCommentBtn}
                                onClick={() => deleteComment(comment.id)}
                                type="button"
                              >
                                DELETE
                              </button>
                            )}
                          </div>
                          <p className={styles.commentText}>{comment.text}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className={styles.commentComposer}>
                <div className={styles.commentInputWrap}>
                  <input
                    value={commentInput}
                    onChange={(event) => setCommentInput(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void handleAddComment(); } }}
                    placeholder="Add a comment..."
                    className={styles.commentInput}
                  />
                </div>
                <button
                  className={styles.commentSend}
                  onClick={() => { void handleAddComment(); }}
                  type="button"
                  style={{ background: commentInput.trim() ? `linear-gradient(135deg, ${getRankTheme(selectedPost.rankKey).c}dd, ${getRankTheme(selectedPost.rankKey).c}88)` : 'var(--color-b1)' }}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path d="M2 7 L12 7 M8 3 L12 7 L8 11" stroke={commentInput.trim() ? '#fff' : 'var(--color-text-muted)'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}

        {selectedEvent && (() => {
          const ev = selectedEvent;
          return (
            <div className={styles.eventDetailOverlay}>
              <div className={styles.eventDetailScrim} onClick={() => setSelectedEvent(null)} />
              <div
                className={styles.eventDetailPanel}
                style={{
                  borderColor: `${ev.accent}55`,
                  backgroundImage: `linear-gradient(180deg, ${ev.accent}22 0%, var(--color-bg2) 50%, var(--color-bg2) 100%)`,
                }}
              >
                <div className={styles.eventDetailHeader} style={{ borderBottomColor: `${ev.accent}30` }}>
                  <div className={styles.eventDetailHandle} />
                  <button className={styles.eventDetailClose} onClick={() => setSelectedEvent(null)} type="button">x</button>
                </div>
                <div className={styles.eventDetailBody}>
                  <div className={styles.eventDetailHero}>
                    <div
                      className={styles.eventDetailHeroIcon}
                      style={{
                        background: `linear-gradient(135deg, ${ev.accent}30, ${ev.accent}10)`,
                        border: `0.5px solid ${ev.accent}80`,
                        color: ev.accent,
                        boxShadow: `0 0 30px ${ev.accent}40 inset`,
                      }}
                    >
                      {ev.art}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className={styles.eventDetailMeta}>
                        <span className={styles.eventType} style={{ color: ev.accent }}>{ev.type}</span>
                        <span className={styles.eventBadge} style={{ background: `${ev.badgeColor}25`, border: `0.5px solid ${ev.badgeColor}`, color: ev.badgeColor }}>{ev.badge}</span>
                      </div>
                      <div className={styles.eventDetailTitle} style={{ textShadow: `0 0 18px ${ev.accent}50` }}>{ev.title}</div>
                      <div className={styles.eventSub} style={{ color: ev.accent }}>{ev.sub}</div>
                    </div>
                  </div>
                  <p className={styles.eventDetailText}>{ev.body}</p>
                  <div className={styles.eventStatsGrid}>
                    {[
                      ['DURATION', ev.type === 'EVENT' ? '7D' : '24H'],
                      ['REWARD', ev.type === 'EVENT' ? '1.8x' : '+XP'],
                      ['TIER', 'S+'],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className={styles.eventStatCell}
                        style={{ background: `${ev.accent}10`, border: `0.5px solid ${ev.accent}40` }}
                      >
                        <div className={styles.eventStatValue} style={{ color: ev.accent }}>{value}</div>
                        <div className={styles.eventStatLabel}>{label}</div>
                      </div>
                    ))}
                  </div>
                  <button
                    className={styles.eventDetailCta}
                    style={{ background: `linear-gradient(135deg, ${ev.accent}cc, ${ev.accent}77)`, boxShadow: `0 0 24px ${ev.accent}60` }}
                    onClick={() => setSelectedEvent(null)}
                    type="button"
                  >
                    ACKNOWLEDGED
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {notifOpen && (
          <div className={styles.notificationOverlay}>
            <div className={styles.notificationScrim} onClick={() => { if (!selectedNotif) setNotifOpen(false); }} />
            <div className={styles.notificationPanel} style={{ borderTopColor: `${color}40` }}>
              <div className={styles.notificationHeader}>
                {selectedNotif ? (
                  <button className={styles.notificationBack} onClick={() => setSelectedNotif(null)} type="button">{'<-'} BACK</button>
                ) : (
                  <span className={styles.notificationLabel} style={{ color }}>Notifications</span>
                )}
                {!selectedNotif && notifications.length > 0 && (
                  <button className={styles.notificationClear} onClick={() => { void clearAllNotifications(); }} type="button">Clear all</button>
                )}
              </div>
              <div className={styles.notificationBody}>
                {!selectedNotif && (notifications.length === 0 ? (
                  <div className={styles.notificationEmpty}>
                    <div className={styles.notificationEmptyIcon}>{'\uD83D\uDD14'}</div>
                    <div className={styles.notificationEmptyText}>No new notifications</div>
                  </div>
                ) : (
                  <div className={styles.notificationList}>
                    {notifications.map((notification) => (
                      <div
                        key={notification.id}
                        className={styles.notificationRow}
                        onClick={() => { void openNotification(notification); }}
                        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void openNotification(notification); } }}
                        role="button"
                        tabIndex={0}
                      >
                        <div className={styles.notificationAccent} style={{ background: notification.accentColor }} />
                        <div className={styles.notificationIcon} style={{ background: `${notification.accentColor}18`, borderColor: `${notification.accentColor}40`, color: notification.accentColor }}>{notifIcon(notification)}</div>
                        <div className={styles.notificationCopy}>
                          <div className={styles.notificationTitle}>{notifTitle(notification)}</div>
                          <div className={styles.notificationSub}>{notifSub(notification)}</div>
                        </div>
                        <div className={styles.notificationMeta}>
                          <span className={styles.notificationTime}>{notification.timestamp}</span>
                          <button className={styles.notificationDismiss} onClick={(event) => { event.stopPropagation(); void dismissNotif(notification.id); }} type="button">x</button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

                {selectedNotif && (
                  <div className={styles.notificationDetail}>
                    <div className={styles.notificationDetailIcon} style={{ background: `${selectedNotif.accentColor}18`, borderColor: `${selectedNotif.accentColor}60`, boxShadow: `0 0 24px ${selectedNotif.accentColor}30`, color: selectedNotif.accentColor }}>{notifIcon(selectedNotif)}</div>
                    <div className={styles.notificationDetailTag} style={{ color: selectedNotif.accentColor, borderColor: `${selectedNotif.accentColor}50` }}>{notifTypeLabel(selectedNotif)}</div>
                    <div className={styles.notificationDetailTitle} style={{ textShadow: `0 0 20px ${selectedNotif.accentColor}60` }}>{notifTitle(selectedNotif)}</div>
                    <div className={styles.notificationDetailSub}>{notifSub(selectedNotif)}</div>
                    {selectedNotif.detailStats && (
                      <div className={styles.notificationStatGrid}>
                        {selectedNotif.detailStats.map(([label, value]) => (
                          <div key={label} className={styles.notificationStatCard}>
                            <span className={styles.notificationStatLabel}>{label}</span>
                            <span className={styles.notificationStatValue} style={{ color: selectedNotif.accentColor }}>{value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {selectedNotif.detailBody && <div className={styles.notificationDetailBody}>{selectedNotif.detailBody}</div>}
                    <div className={styles.notificationTime}>{selectedNotif.timestamp}</div>
                    <button className={styles.notificationDetailDismiss} onClick={() => { const notificationId = selectedNotif.id; setSelectedNotif(null); void dismissNotif(notificationId); }} type="button" style={{ color: selectedNotif.accentColor, borderColor: `${selectedNotif.accentColor}60` }}>Dismiss</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
