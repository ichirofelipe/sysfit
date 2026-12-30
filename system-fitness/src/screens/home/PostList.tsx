import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, MessageCircle, Send } from 'lucide-react';
import { ModerationMenu } from '../../components/Moderation';
import { HunterStrip } from '../../components/HunterStrip';
import { findSticker } from '../../lib/premiumCatalog';
import { usePages } from './usePages';
import a from '../arena/Arena.module.css';
import { Popup } from '../../components/Popup/Popup';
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
  readSupabaseFeedComments,
  type Cursor,
  toggleSupabaseFeedLike,
} from '../../services/supabaseFeed';
import type { usePostPage } from './usePostPage';
import styles from './HomeScreen.module.css';

type FeedPostItem = Omit<PersistedFeedPost,'createdAt'>;
type FeedCommentView = Omit<PersistedFeedComment,'createdAt'>;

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

type Props = {feed:ReturnType<typeof usePostPage>; onWrite?:()=>void};

export function PostList({feed,onWrite}:Props) {
  const navigate = useNavigate();
  const {userId,currentUser,scope:feedFilter,posts} = feed;
  const currentUserName = currentUser?.name?.trim() || 'Anonymous Hunter';
  const currentUserAvatarUrl = currentUser?.avatarUrl;
  const currentUserDisplayMode = currentUser?.displayMode;
  const rank = readProgression().rank;
  const onProfile = feedFilter==='mine' || typeof feedFilter==='object';
  const color = '#5bc8ff';
  const [commenting, setCommenting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [selectedPost, setSelectedPost] = useState<FeedPostItem | null>(null);
  const [commentInput, setCommentInput] = useState('');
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
  const showPosts = posts.status==='ready' || feedPosts.length>0 || posts.hasMore;
  const postSectionLabel = feedFilter==='following'?'Following':
    feedFilter==='clan'?'Clan posts':feedFilter==='public'?'Public hunter posts':null;

  function openPost(post:FeedPostItem) {
    setSelectedPost(post);
    setCommentInput('');
    setCommentError('');
  }

  function afterBlock(authorId?:string) {
    if(typeof feedFilter==='object' && feedFilter.authorId===authorId)navigate('/feed',{replace:true});
  }

  function changeCount(id:string,delta:number){
    const change=<T extends FeedPostItem>(p:T)=>p.id===id?{...p,comments:Math.max(0,p.comments+delta)}:p;
    setSelectedPost(current=>current?change(current):null);
    setFeedPosts(list=>list.map(change));
  }

  function openHunterProfile(event: React.MouseEvent | React.KeyboardEvent, profileId: string, rankKey: Rank, hunterName: string) {
    event.stopPropagation();
    if(onProfile && profileId===selectedPost?.userId){setSelectedPost(null);return;}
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

  return <>
    {posts.status==='loading' && <p role="status">Loading posts…</p>}
    {showPosts && filteredPosts.length===0 && <div className={styles.emptyFeed}>
      <img src="/arena/icon-12.webp" alt="" width="70" style={{margin:'auto'}}/>
      <strong>{feedFilter==='mine'?'Your first post starts here':typeof feedFilter==='object'?'No public posts yet':'No posts here yet'}</strong>
      {feedFilter==='clan' ? <>
        <p>Talk privately with your clan in its shared hall.</p>
        <button type="button" onClick={()=>navigate('/rooms/clan')}>Open clan room</button>
      </> : onWrite && <>
        <p>{feedFilter==='following'?'Follow hunters from their posts to see their updates here.':'Share a training update or challenge your fellow hunters.'}</p>
        <button type="button" onClick={onWrite}>Write a post</button>
      </>}
    </div>}
    {showPosts && filteredPosts.length>0 && postSectionLabel &&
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
          onClick={() => openPost(post)}
          onKeyDown={(event) => {
            if (event.target===event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              openPost(post);
            }
          }}
          role="button"
          tabIndex={0}
        >
          <OrnateCard accent={pr.c} style={{ marginBottom: 14, position: 'relative' }}>
            <div className={styles.postHeader}>
              {onProfile ? <div className={styles.postMeta}>
                <span className={styles.postTime}>{post.time}</span>
                {post.isClan && <span className={styles.clanBadge}>Clan</span>}
              </div> : <button className={styles.postAuthor} type="button"
                onClick={event=>openHunterProfile(event,post.userId ?? post.id,post.rankKey,post.hunter)}
                aria-label={`View ${post.hunter}'s profile`}>
                <HunterIdentityBadge rank={post.rankKey} avatarUrl={post.avatarUrl}
                  displayMode={post.displayMode} size={34} animated={false} alt=""/>
                <span className={styles.postMeta}>
                  <span className={styles.postNameRow}>
                    <span className={styles.postHunterName}>{post.hunter}</span>
                    <span className={styles.postTypeTag} style={{color:postTypeColor,borderColor:postTypeColor+'50'}}>
                      {postTypeLabel}
                    </span>
                  </span>
                  <span className={styles.postTime}>{post.time}</span>
                </span>
              </button>}
              {post.userId && <ModerationMenu kind="post" mine={isOwnPost} author={post.userId} id={post.id} name={post.hunter}
                onBlock={()=>afterBlock(post.userId)}
                onDelete={()=>setFeedPosts(list=>list.filter(p=>p.id!==post.id))}/>}
            </div>
            {!onProfile && post.styleCard && <HunterStrip card={post.styleCard} name={post.hunter} rank={post.rankKey}/>}
            {post.milestone && <span className={a.tag}><img src={post.milestone==='Workout complete'?'/arena/icon-2.webp':'/arena/icon-0.webp'} width="31" alt=""/>{post.milestone}{post.milestone!=='Workout complete' && ' · Camera checked'}</span>}
            <div className={styles.postContent}>{post.content}</div>
            <div className={styles.postFooter} style={{ borderTopColor: `${pr.c}20` }}>
              <button className={styles.postAction} type="button" aria-pressed={!!liked[post.id]}
                onClick={event=>{event.stopPropagation();void toggleLike(post.id);}}>
                <Heart size={18} fill={liked[post.id]?'currentColor':'none'}/>
                {post.likes || ''} {post.likes>1?'Likes':'Like'}
              </button>
              <button className={styles.postAction} type="button"
                onClick={event=>{event.stopPropagation();openPost(post);}}>
                <MessageCircle size={18}/>{commentCount || ''} {commentCount>1?'Comments':'Comment'}
              </button>
            </div>
          </OrnateCard>
        </div>
      );
    })}
    {(posts.hasMore || posts.status==='error') &&
      <button ref={nextPage} className={a.secondary} style={{width:'100%'}} onClick={posts.more} disabled={posts.status==='more'}>
        {posts.status==='error'?'Couldn’t load posts. Retry':posts.status==='more'?'Loading…':'Load more posts'}
      </button>}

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
                          author={comment.userId} id={comment.id} name={comment.hunter} onBlock={()=>afterBlock(comment.userId)}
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
  </>;
}
