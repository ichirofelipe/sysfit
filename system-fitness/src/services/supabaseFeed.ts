import type { Rank } from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import {
  appendFeedComment,
  appendFeedPost,
  readFeedComments,
  readFeedPosts,
  type PersistedFeedComment,
  type PersistedFeedPost,
  updateAllUserFeedRank,
} from './sessionPersistence';
import { readHunterIdentities, publicStyles } from './profileIdentity';

type FeedPostRow = {
  liked?:boolean;
  milestone?:string;
  id: string;
  user_id: string;
  hunter_name: string;
  rank_key: Rank;
  content: string;
  likes_count: number;
  comments_count: number;
  is_clan: boolean;
  created_at: string;
};

type FeedCommentRow = {
  id: string;
  post_id: string;
  user_id: string;
  hunter_name: string;
  rank_key: Rank;
  text: string;
  created_at: string;
};



function formatFeedTime(createdAt: string): string {
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return 'Just now';

  const diffMs = Math.max(0, Date.now() - createdMs);
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes} min ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function mapFeedPost(row: FeedPostRow): PersistedFeedPost {
  return {
    id: row.id,
    userId: row.user_id,
    hunter: row.hunter_name,
    rankKey: row.rank_key,
    createdAt: row.created_at,
    content: row.content,
    milestone:row.milestone,
    likes: row.likes_count,
    comments: row.comments_count,
    isClan: row.is_clan,
    time: formatFeedTime(row.created_at),
  };
}

function mapFeedComment(row: FeedCommentRow): PersistedFeedComment {
  return {
    id: row.id,
    postId: row.post_id,
    userId: row.user_id,
    hunter: row.hunter_name,
    rankKey: row.rank_key,
    createdAt: row.created_at,
    text: row.text,
    time: formatFeedTime(row.created_at),
  };
}

async function attachPostIdentities(posts: PersistedFeedPost[]): Promise<PersistedFeedPost[]> {
  const ids=posts.flatMap(p=>p.userId?[p.userId]:[]);
  const [identities,styles]=await Promise.all([readHunterIdentities(ids),publicStyles(ids)]);
  return posts.map((post) => {
    const identity = post.userId ? identities[post.userId] : undefined;
    return {
      ...post,
      styleCard:styles.get(post.userId??''),
      hunter: identity?.name ?? post.hunter,
      rankKey: identity?.rank ?? post.rankKey,
      avatarUrl: identity?.avatarUrl,
      displayMode: identity?.displayMode,
    };
  });
}

async function attachCommentIdentities(comments: PersistedFeedComment[]): Promise<PersistedFeedComment[]> {
  const identities = await readHunterIdentities(comments.map((comment) => comment.userId));
  return comments.map((comment) => {
    const identity = comment.userId ? identities[comment.userId] : undefined;
    return {
      ...comment,
      hunter: identity?.name ?? comment.hunter,
      rankKey: identity?.rank ?? comment.rankKey,
      avatarUrl: identity?.avatarUrl,
      displayMode: identity?.displayMode,
    };
  });
}

export type Cursor={created_at:string;id:string};
export type FeedScope='following'|'clan'|'mine'|'public'|'all'|{authorId:string};
function nextCursor(rows:Cursor[],size:number) {
  const last=rows[size-1];
  return rows.length>size ? {created_at:last.created_at,id:last.id} : undefined;
}
export async function readSupabaseFeedPosts(userId:string,filter:FeedScope,cursor?:Cursor) {
  if(!isSupabaseConfigured() || userId==='guest') {
    const posts=readFeedPosts().filter(p=>{
      if(typeof filter==='object')return p.userId===filter.authorId && !p.isClan;
      if(filter==='mine')return p.userId===userId;
      if(filter==='public')return !p.isClan && p.userId!==userId;
      return filter==='clan'?p.isClan:filter==='all';
    });
    return {items:posts,liked:{},next:undefined};
  }
  const scope=typeof filter==='object'?{filter:'author',author_id:filter.authorId}:{filter};
  const {data,error}=await getSupabaseBrowserClient().rpc('feed_page',{payload:{...scope,...cursor}});
  if(error)throw error;
  const rows=(data??[]) as FeedPostRow[];
  const page=rows.slice(0,12);
  return {items:await attachPostIdentities(page.map(mapFeedPost)),next:nextCursor(rows,12),
    liked:Object.fromEntries(page.map(row=>[row.id,!!row.liked]))};
}

export async function toggleSupabaseFeedLike(userId: string, postId: string): Promise<{ liked: boolean; likes: number }> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return { liked: false, likes: 0 };
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc('toggle_feed_like', {
    requested_post_id: postId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const payload = data as { liked?: boolean; likes?: number } | null;
  return {
    liked: payload?.liked === true,
    likes: Math.max(0, Number(payload?.likes ?? 0)),
  };
}

export async function appendSupabaseFeedPost(
  userId: string,
  post: {
    hunter: string;
    rankKey: Rank;
    avatarUrl?: string;
    displayMode?: 'rank' | 'avatar';
    content: string;
    milestone?:string;
    likes: number;
    comments: number;
    isClan: boolean;
  },
): Promise<PersistedFeedPost> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return appendFeedPost({...post,userId});
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('feed_posts')
    .insert({
      user_id: userId,
      hunter_name: post.hunter,
      rank_key: post.rankKey,
      content: post.content,
      ...(post.milestone?{milestone:post.milestone}:{}),
      likes_count: post.likes,
      comments_count: post.comments,
      is_clan: post.isClan,
    })
    .select('*')
    .single<FeedPostRow>();

  if (error) {
    throw new Error(error.message);
  }

  const [saved]=await attachPostIdentities([mapFeedPost(data)]);
  return saved;
}

export async function readSupabaseFeedComments(userId:string, postId:string, cursor?:Cursor) {
  if(!isSupabaseConfigured() || userId==='guest')return {items:readFeedComments(postId),next:undefined};
  const {data,error}=await getSupabaseBrowserClient().rpc('discussion_page',{payload:{post_id:postId,...cursor}});
  if(error)throw error;
  const rows=(data??[]) as FeedCommentRow[];
  return {items:await attachCommentIdentities(rows.slice(0,20).map(mapFeedComment)),next:nextCursor(rows,20)};
}

export async function appendSupabaseFeedComment(
  userId: string,
  comment: {
    postId: string;
    hunter: string;
    rankKey: Rank;
    avatarUrl?: string;
    displayMode?: 'rank' | 'avatar';
    text: string;
  },
): Promise<PersistedFeedComment> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return appendFeedComment({...comment,userId});
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('feed_comments')
    .insert({
      user_id: userId,
      post_id: comment.postId,
      hunter_name: comment.hunter,
      rank_key: comment.rankKey,
      text: comment.text,
    })
    .select('id, post_id, user_id, hunter_name, rank_key, text, created_at')
    .single<FeedCommentRow>();

  if (error) {
    throw new Error(error.message);
  }

  return { ...mapFeedComment(data), avatarUrl: comment.avatarUrl, displayMode: comment.displayMode };
}

/**
 * Batch-update rank_key on all feed posts and comments for a user after rank promotion.
 * Falls back to localStorage update if Supabase is not configured.
 */
export async function updateSupabaseFeedRank(userId: string, hunterName: string, newRank: Rank): Promise<void> {
  updateAllUserFeedRank(hunterName, newRank);

  if (!isSupabaseConfigured() || !userId || userId === 'guest') return;

  const supabase = getSupabaseBrowserClient();

  await supabase
    .from('feed_posts')
    .update({ rank_key: newRank })
    .eq('user_id', userId)
    .then(() => {});

  await supabase
    .from('feed_comments')
    .update({ rank_key: newRank })
    .eq('user_id', userId)
    .then(() => {});
}
