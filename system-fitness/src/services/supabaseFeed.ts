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
import { readHunterIdentities } from './profileIdentity';

type FeedPostRow = {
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

type FeedReactionRow = {
  post_id: string;
  user_id: string;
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
  const identities = await readHunterIdentities(posts.map((post) => post.userId));
  return posts.map((post) => {
    const identity = post.userId ? identities[post.userId] : undefined;
    return {
      ...post,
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

export async function readSupabaseFeedPosts(userId: string): Promise<PersistedFeedPost[]> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return readFeedPosts();
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('feed_posts')
    .select('id, user_id, hunter_name, rank_key, content, likes_count, comments_count, is_clan, created_at')
    .order('created_at', { ascending: false })
    .returns<FeedPostRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return attachPostIdentities((data ?? []).map(mapFeedPost));
}

export async function readSupabaseFeedPostsByUser(userId: string): Promise<PersistedFeedPost[]> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return readFeedPosts().filter((post) => post.userId === userId);
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('feed_posts')
    .select('id, user_id, hunter_name, rank_key, content, likes_count, comments_count, is_clan, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .returns<FeedPostRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return attachPostIdentities((data ?? []).map(mapFeedPost));
}

export async function readSupabaseFeedLikeState(userId: string, postIds: string[]): Promise<Record<string, boolean>> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest' || postIds.length === 0) {
    return {};
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('feed_reactions')
    .select('post_id, user_id, created_at')
    .eq('user_id', userId)
    .in('post_id', postIds)
    .returns<FeedReactionRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).reduce<Record<string, boolean>>((acc, row) => {
    acc[row.post_id] = true;
    return acc;
  }, {});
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
    likes: number;
    comments: number;
    isClan: boolean;
  },
): Promise<PersistedFeedPost> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return appendFeedPost(post);
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('feed_posts')
    .insert({
      user_id: userId,
      hunter_name: post.hunter,
      rank_key: post.rankKey,
      content: post.content,
      likes_count: post.likes,
      comments_count: post.comments,
      is_clan: post.isClan,
    })
    .select('id, user_id, hunter_name, rank_key, content, likes_count, comments_count, is_clan, created_at')
    .single<FeedPostRow>();

  if (error) {
    throw new Error(error.message);
  }

  return { ...mapFeedPost(data), avatarUrl: post.avatarUrl, displayMode: post.displayMode };
}

export async function readSupabaseFeedComments(userId: string, postId?: string): Promise<PersistedFeedComment[]> {
  if (!isSupabaseConfigured() || !userId || userId === 'guest') {
    return readFeedComments(postId);
  }

  const supabase = getSupabaseBrowserClient();
  let query = supabase
    .from('feed_comments')
    .select('id, post_id, user_id, hunter_name, rank_key, text, created_at')
    .order('created_at', { ascending: true });

  if (postId) {
    query = query.eq('post_id', postId);
  }

  const { data, error } = await query.returns<FeedCommentRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return attachCommentIdentities((data ?? []).map(mapFeedComment));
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
    return appendFeedComment(comment);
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
