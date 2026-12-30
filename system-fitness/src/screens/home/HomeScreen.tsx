import {useAssessment} from '../../services/hunterAssessment';
import { ModerationMenu } from '../../components/Moderation';
import { Link, useLocation } from 'react-router-dom';
import { HunterStrip } from '../../components/HunterStrip';
import { findSticker } from '../../lib/premiumCatalog';
import { usePages } from './usePages';
import a from '../arena/Arena.module.css';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Bell, Globe2, Heart, MessageCircle, Send, Plus, RefreshCw, AudioLines, ChevronRight } from 'lucide-react';
import { Popup } from '../../components/Popup/Popup';
import { EventPopup } from './EventPopup';
import { useNavigate } from 'react-router-dom';
import { Hub } from '../../components/Hub/Hub';
import { HunterIdentityBadge, OrnateCard } from '../../components';
import type { Rank } from '../../domain/types';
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
  type Cursor,
  readSupabaseFeedPosts,
  toggleSupabaseFeedLike,
} from '../../services/supabaseFeed';
import { useInbox } from '../overlays/useInbox';
import { Inbox } from '../overlays/Inbox';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './HomeScreen.module.css';

interface FeedPostItem {
  milestone?:string;
  styleCard?:PersistedFeedPost['styleCard'];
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

type FeedFilter = 'following' | 'all' | 'events' | 'clan' | 'public' | 'mine';

const FEED_FILTERS: Array<{ id: FeedFilter; label: string }> = [
  { id: 'all', label: 'Latest' },
  { id: 'following', label: 'Following' },
  { id: 'clan', label: 'Clan' },
  { id: 'public', label: 'Hunters' },
  { id: 'mine', label: 'Mine' },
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

const STATIC_POSTS: FeedPostItem[] = [
  { id: 'p1', hunter: 'Zara Voss', rankKey: 'B', time: '18 min ago', content: 'Ready to take the Rank A exam. Iron Republic clan is pushing hard this week.', likes: 24, comments: 2, isClan: false },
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

export function HomeScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const userId = currentUser?.id ?? 'guest';
  const currentUserName = currentUser?.name?.trim() || 'Anonymous Hunter';
  const currentUserAvatarUrl = currentUser?.avatarUrl;
  const currentUserDisplayMode = currentUser?.displayMode;
  const {state}=useLocation();
  const [achievement,setAchievement]=useState<string|undefined>(state?.achievement);
  const [postOpen, setPostOpen] = useState(!!state?.draft);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(state?.draft)navigate('/feed',{replace:true,state:null});
  },[state,navigate]);
  const [composerText, setComposerText] = useState<string>(state?.draft??'');
  const [posting, setPosting] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [postError, setPostError] = useState('');
  const [commentError, setCommentError] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const inbox = useInbox();
  const [selectedPost, setSelectedPost] = useState<FeedPostItem | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  useEffect(()=>{
    const refresh=()=>{setSelectedPost(null);setVersion(v=>v+1);};
    window.addEventListener('sysfit:blocks',refresh);
    return ()=>window.removeEventListener('sysfit:blocks',refresh);
  },[]);
  const [selectedEvent, setSelectedEvent] = useState<ReturnType<typeof buildEvents>[number] | null>(null);

  const progression = readProgression();
  const rank = progression.rank as Rank;
  const color = '#5bc8ff';
  const canJoinClan = rank !== 'E';
  const [openedAt] = useState(Date.now);
  const {data:assessment}=useAssessment();
  const recalibrationDue=assessment?.records
    ? Object.values(assessment.records).some(r=>Date.parse(assessment.serverTime)-Date.parse(r.finished)>=30*86400000)
    : !!progression.lastCalibrationDate && openedAt-new Date(progression.lastCalibrationDate).getTime()>=30*86400000;
  const events = buildEvents(recalibrationDue);
  const fetchPosts=useCallback((cursor?:Cursor)=>readSupabaseFeedPosts(userId,feedFilter==='events'?'all':feedFilter,cursor),[userId,feedFilter]);
  const posts=usePages<PersistedFeedPost>(feedFilter==='events'?'':userId+':'+feedFilter+':'+version,fetchPosts);
  const {items:feedPosts,setItems:setFeedPosts,liked,setLiked}=posts;
  const nextPage=useRef<HTMLButtonElement>(null);
  const {more,hasMore,status}=posts;
  useEffect(()=>{
    const marker=nextPage.current;
    if(!marker || !hasMore || status!=='ready' || typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){
        observer.disconnect();
        more();
      }
    },{rootMargin:'0px 0px 350px'});
    observer.observe(marker);
    return ()=>observer.disconnect();
  },[more,hasMore,status]);
  const postId=selectedPost?.id??'';
  const fetchDiscussion=useCallback((cursor?:Cursor)=>readSupabaseFeedComments(userId,postId,cursor),[userId,postId]);
  const discussion=usePages<PersistedFeedComment>(postId && !postId.startsWith('p')?userId+':'+postId:'',fetchDiscussion);
  const setPersistedComments=discussion.setItems;
  const filteredPosts:FeedPostItem[]=SHOW_DEMO_FEED && feedFilter==='all'?[...feedPosts,...STATIC_POSTS]:feedPosts;
  const showEvents = feedFilter === 'events';
  const showPosts=feedFilter!=='events' && (posts.status==='ready'||feedPosts.length>0||posts.hasMore);
  const postSectionLabel = feedFilter==='following'?'Following':
    feedFilter === 'clan' ? 'Clan Posts' :
    feedFilter === 'public' ? 'Public Hunter Posts' :
    feedFilter === 'mine' ? 'My Posts' :
    'Latest posts';

  function changeCount(id:string,delta:number){
    const change=<T extends FeedPostItem>(p:T)=>p.id===id?{...p,comments:Math.max(0,p.comments+delta)}:p;
    setSelectedPost(current=>current?change(current):null);
    setFeedPosts(list=>list.map(change));
  }

  function openHunterProfile(event: React.MouseEvent | React.KeyboardEvent, profileId: string, rankKey: Rank, hunterName: string) {
    event.stopPropagation();
    if(profileId===userId){navigate('/profile');return;}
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
  async function handleSubmitPost() {
    const trimmed = composerText.trim();
    if (!trimmed || posting) return;
    setPosting(true);
    setPostError('');
    try {
      const nextPost = await appendSupabaseFeedPost(userId, {
        hunter: currentUserName,
        rankKey: rank,
        avatarUrl: currentUserAvatarUrl,
        displayMode: currentUserDisplayMode,
        content: trimmed,
        milestone: achievement,
        likes: 0,
        comments: 0,
        isClan: false,
      });
      if(feedFilter==='mine' || feedFilter==='all'){
        setFeedPosts(prev=>[nextPost,...prev.filter(p=>p.id!==nextPost.id)]);
      }else setFeedFilter('all');
      setComposerText('');
      setAchievement(undefined);
      setPostOpen(false);
    } catch {
      setPostError('Could not publish your post. Please try again.');
    } finally {
      setPosting(false);
    }
  }
  async function handleAddComment() {
    const trimmed = commentInput.trim();
    if (!selectedPost || !trimmed || commenting) return;
    setCommenting(true);
    setCommentError('');
    try {
      const nextComment = await appendSupabaseFeedComment(userId, {
        postId: selectedPost.id,
        hunter: currentUserName,
        rankKey: rank,
        avatarUrl: currentUserAvatarUrl,
        displayMode: currentUserDisplayMode,
        text: trimmed,
      });
      setPersistedComments(prev=>[nextComment,...prev]);
      changeCount(selectedPost.id,1);
      setCommentInput('');
    } catch {
      setCommentError('Could not send your comment. Please try again.');
    } finally {
      setCommenting(false);
    }
  }
  const comments:FeedCommentView[]=SHOW_DEMO_FEED && STATIC_POST_COMMENTS[postId] || discussion.items.filter(c=>c.postId===postId);
  return (
    <Hub onNotifications={()=>setNotifOpen(true)} unread={inbox.items?.some(n=>!n.read)}>
      <div className={styles.screen} data-user={userId}>
        <div className={styles.feedHeader}>
          <h1 className={styles.feedTitle}>Community</h1>
          <button className={styles.refresh} type="button" aria-label="Refresh posts" disabled={showEvents || posts.status==='loading'} onClick={()=>setVersion(v=>v+1)}><RefreshCw size={17}/></button>
          {canJoinClan && <Link className={styles.clansLink} to="/social/clans">Clans</Link>}
          <button className={styles.postBtn} type="button" onClick={()=>{setSelectedPost(null);setPostOpen(true);}}>
            <Plus size={18} aria-hidden/>Post
          </button>
        </div>
        {canJoinClan && <Link className={styles.rooms} to="/rooms">
          <AudioLines size={21}/>Hunter rooms <span>Voice &amp; text</span><ChevronRight size={17}/>
        </Link>}
        <div className={styles.feedScroll}>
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

          {showEvents && (
            <>
              <div className={styles.feedSectionLabel} style={{ color }}>
                Events &amp; Updates
              </div>
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className={styles.eventCardTap}
                  onClick={() => {
                    setNotifOpen(false);
                    setSelectedPost(null);
                    setPostOpen(false);
                    setSelectedEvent(ev);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setNotifOpen(false);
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
            </>
          )}

          {feedFilter!=='events' && posts.status==='loading' && <p role="status">Loading posts…</p>}
          {showPosts && filteredPosts.length===0 && <div className={styles.emptyFeed}>
            <img src="/arena/icon-12.webp" alt="" width="70" style={{margin:'auto'}}/>
            <strong>{feedFilter==='mine'?'Your first post starts here':'No posts here yet'}</strong>
            {feedFilter==='clan' ? <>
              <p>Talk privately with your clan in its shared hall.</p>
              <button type="button" onClick={()=>navigate('/rooms/clan')}>Open clan room</button>
            </> : <>
              <p>{feedFilter==='following'?'Follow hunters from their posts to see their updates here.':'Share a training update or challenge your fellow hunters.'}</p>
              <button type="button" onClick={()=>setPostOpen(true)}>Write a post</button>
            </>}
          </div>}
          {showPosts && filteredPosts.length>0 && feedFilter!=='all' &&
            <div className={styles.feedSectionLabel} style={{color}}>{postSectionLabel}</div>}
          {showPosts && filteredPosts.map((post) => {
            const pr = getRankTheme(post.rankKey);
            const commentCount = post.comments;
            const isOwnPost = post.userId === userId;
            const postTypeLabel = isOwnPost ? 'YOU' : post.isClan ? 'CLAN' : 'HUNTER';
            const postTypeColor = isOwnPost ? '#ffc040' : post.isClan ? pr.c : color;
            return (
              <div
                key={post.id}
                className={styles.postCardTap}
                onClick={() => {
                  setNotifOpen(false);
                  setSelectedPost(post);
                  setCommentInput('');
                }}
                onKeyDown={(event) => {
                  if (event.target===event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    setNotifOpen(false);
                    setSelectedPost(post);
                    setCommentInput('');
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
                    {post.userId && <ModerationMenu kind="post" mine={isOwnPost} author={post.userId} id={post.id} name={post.hunter}
                      onDelete={()=>setFeedPosts(list=>list.filter(p=>p.id!==post.id))}/>}
                  </div>
                  {post.styleCard && <HunterStrip card={post.styleCard} name={post.hunter} rank={post.rankKey}/>}
                  {post.milestone && <span className={a.tag}><img src={post.milestone==='Workout complete'?'/arena/icon-2.webp':'/arena/icon-0.webp'} width="31" alt=""/>{post.milestone}{post.milestone!=='Workout complete' && ' · Camera checked'}</span>}
                  <div className={styles.postContent}>{post.content}</div>
                  <div className={styles.postFooter} style={{ borderTopColor: `${pr.c}20` }}>
                    <button className={styles.postAction} type="button" aria-pressed={!!liked[post.id]}
                      onClick={event=>{event.stopPropagation();void toggleLike(post.id);}}>
                      <Heart size={18} fill={liked[post.id]?'currentColor':'none'}/>
                      {post.likes || ''} {post.likes>1?'Likes':'Like'}
                    </button>
                    <button className={styles.postAction} type="button"
                      onClick={event=>{event.stopPropagation();setSelectedPost(post);setCommentInput('');setCommentError('');}}>
                      <MessageCircle size={18}/>{commentCount || ''} {commentCount>1?'Comments':'Comment'}
                    </button>
                  </div>
                </OrnateCard>
              </div>
            );
          })}
          {feedFilter!=='events' && (posts.hasMore || posts.status==='error') &&
            <button ref={nextPage} className={a.secondary} style={{width:'100%'}} onClick={posts.more} disabled={posts.status==='more'}>
              {posts.status==='error'?'Couldn’t load posts. Retry':posts.status==='more'?'Loading…':'Load more posts'}
            </button>}
          <div style={{ height: 12 }} />
        </div>

        {postOpen && (
          <Popup title="New post" onClose={() => setPostOpen(false)}>
            <div className={styles.audience}>
              <Globe2 size={16} aria-hidden /> Visible to the community
            </div>
            {achievement && <button type="button" className={a.tag} onClick={()=>setAchievement(undefined)}>Result attached · Remove ×</button>}
            <textarea
              data-focus
              aria-label="Post text"
              className={styles.composerTextarea}
              value={composerText}
              onChange={event => { setComposerText(event.target.value); setPostError(''); }}
              placeholder="Share a workout, win or challenge…"
              disabled={posting}
              rows={4}
            />
            {postError && <p className={styles.error} role="alert">{postError}</p>}
            <div className={styles.composerActions}>
              <button className={styles.secondary} onClick={() => setPostOpen(false)} type="button">Cancel</button>
              <button className={styles.primary} type="button" onClick={() => void handleSubmitPost()}
                disabled={!composerText.trim() || posting}>
                <Send size={16} aria-hidden />{posting ? 'Posting…' : 'Post'}
              </button>
            </div>
          </Popup>
        )}

        {selectedPost && (
          <Popup title="Discussion" onClose={() => { setSelectedPost(null); setCommentError(''); }}
            footer={<>
              {commentError && <p className={styles.error} role="alert">{commentError}</p>}
              <form className={styles.commentComposer} onSubmit={event => {
                event.preventDefault();
                void handleAddComment();
              }}>
                <input
                  value={commentInput}
                  onChange={event => { setCommentInput(event.target.value); setCommentError(''); }}
                  placeholder="Add a comment…"
                  aria-label="Add a comment"
                  className={styles.commentInput}
                  disabled={commenting}
                />
                <button type="submit" aria-label="Send comment" className={styles.primary}
                  disabled={commenting || !commentInput.trim()}>
                  <Send size={18} aria-hidden />
                </button>
              </form>
            </>}>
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
                {selectedPost.milestone && <span className={a.tag}>{selectedPost.milestone}</span>}
                <div className={styles.postDetailContent}>{selectedPost.content}</div>

            <div className={styles.postDetailStats}>
              <button type="button" aria-pressed={!!liked[selectedPost.id]} onClick={() => void toggleLike(selectedPost.id)}>
                <Heart size={17} fill={liked[selectedPost.id] ? 'currentColor' : 'none'}/>
                {selectedPost.likes} {selectedPost.likes === 1 ? 'like' : 'likes'}
              </button>
              <span><MessageCircle size={17}/>{selectedPost.comments} {selectedPost.comments === 1 ? 'comment' : 'comments'}</span>
            </div>
            {discussion.status==='loading' && !postId.startsWith('p') && <p role="status">Loading discussion…</p>}
            {discussion.status==='ready' && !comments.length && <p className={styles.emptyDiscussion}>Be the first to comment.</p>}
                <div className={styles.commentList}>
                  {comments.map((comment) => {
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
                            {comment.userId && <ModerationMenu kind="comment" mine={comment.userId===userId}
                              author={comment.userId} id={comment.id} name={comment.hunter}
                              onDelete={()=>{setPersistedComments(list=>list.filter(c=>c.id!==comment.id));changeCount(postId,-1);}}/>}
                          </div>
                          <p className={styles.commentText}>{findSticker(comment.text)?.name ?? comment.text}</p>
                        </div>
                      </div>
                    );
                  })}
                  {(discussion.hasMore || discussion.status==='error') && <button className={a.secondary} disabled={discussion.status==='more'} onClick={discussion.more}>
                    {discussion.status==='error'?'Couldn’t load comments. Retry':discussion.status==='more'?'Loading…':'Older comments'}
                  </button>}
                </div>
          </Popup>
        )}

        {selectedEvent && <EventPopup event={selectedEvent} onClose={() => setSelectedEvent(null)} />}

        {notifOpen && (
          <Popup title="Notifications" icon={<Bell/>} onClose={()=>setNotifOpen(false)}>
            <Inbox inbox={inbox}/>
          </Popup>
        )}
      </div>
    </Hub>
  );
}
