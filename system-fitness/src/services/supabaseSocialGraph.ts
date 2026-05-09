import type { Rank, StatBlock, TrustBadgeTier } from '../domain/types';
import {
  EMPTY_SOCIAL_DATA,
  type OtherHunterPost,
  type OtherHunterProfileData,
  type ProfileSocialData,
  type SocialListItem,
} from '../lib/socialTypes';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';

const RANK_ORDER: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch'];

const RANK_TITLES: Record<Rank, string> = {
  E: 'Unranked Hunter',
  D: 'Initiate',
  C: 'Hunter',
  B: 'Elite Hunter',
  A: 'Apex Hunter',
  S: 'Apex Sovereign',
  SS: 'National Level',
  SSS: 'National Elite',
  Monarch: 'Monarch',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ProfileRow = {
  id: string;
  name: string;
};

type ProgressionRow = {
  user_id: string;
  rank: string;
  level: number;
  strength: number;
  speed: number;
  stamina: number;
  discipline: number;
  streak_days: number;
};

type TrustBadgeRow = {
  tier: TrustBadgeTier;
};

type FollowRow = {
  follower_user_id: string;
  following_user_id: string;
  created_at: string;
};

type ReactionRow = {
  post_id: string;
  user_id: string;
  created_at: string;
};

type FeedPostRow = {
  id: string;
  content: string;
  likes_count: number;
  created_at: string;
};

type UserSummary = {
  userId: string;
  name: string;
  rankKey: Rank;
};

function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function normalizeRank(value: unknown): Rank {
  return RANK_ORDER.includes(value as Rank) ? (value as Rank) : 'E';
}

function formatRelativeTime(createdAt: string): string {
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return 'Recently';

  const diffMs = Math.max(0, Date.now() - createdMs);
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays}d ago`;
}

function formatCount(value: number): string {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}m`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(value);
}

export function formatSocialCount(value: number): string {
  return formatCount(Math.max(0, value));
}

async function readUserSummaries(userIds: string[]): Promise<Map<string, UserSummary>> {
  const uniqueIds = [...new Set(userIds.filter(isUuid))];
  const map = new Map<string, UserSummary>();
  if (uniqueIds.length === 0) return map;

  const supabase = getSupabaseBrowserClient();
  const [profilesResult, progressionResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name')
      .in('id', uniqueIds)
      .returns<ProfileRow[]>(),
    supabase
      .from('progression_state')
      .select('user_id, rank, level, strength, speed, stamina, discipline, streak_days')
      .in('user_id', uniqueIds)
      .returns<ProgressionRow[]>(),
  ]);

  if (profilesResult.error) throw new Error(profilesResult.error.message);
  if (progressionResult.error) throw new Error(progressionResult.error.message);

  const progressionByUserId = new Map((progressionResult.data ?? []).map((row) => [row.user_id, row]));
  for (const profile of profilesResult.data ?? []) {
    map.set(profile.id, {
      userId: profile.id,
      name: profile.name?.trim() || 'Hunter',
      rankKey: normalizeRank(progressionByUserId.get(profile.id)?.rank),
    });
  }

  return map;
}

function buildFollowItem(
  userId: string,
  createdAt: string,
  summaries: Map<string, UserSummary>,
  note: string,
): SocialListItem | null {
  const summary = summaries.get(userId);
  if (!summary) return null;

  return {
    userId: summary.userId,
    name: summary.name,
    rankKey: summary.rankKey,
    time: formatRelativeTime(createdAt),
    note,
  };
}

export async function readProfileSocialData(
  targetUserId: string,
  currentUserId: string | null | undefined,
): Promise<ProfileSocialData> {
  if (!isSupabaseConfigured() || !isUuid(targetUserId)) {
    return EMPTY_SOCIAL_DATA;
  }

  const supabase = getSupabaseBrowserClient();
  const [
    followerCountResult,
    followingCountResult,
    followerRowsResult,
    followingRowsResult,
    ownPostsResult,
    isFollowingResult,
  ] = await Promise.all([
    supabase
      .from('social_follows')
      .select('follower_user_id', { count: 'exact', head: true })
      .eq('following_user_id', targetUserId),
    supabase
      .from('social_follows')
      .select('following_user_id', { count: 'exact', head: true })
      .eq('follower_user_id', targetUserId),
    supabase
      .from('social_follows')
      .select('follower_user_id, following_user_id, created_at')
      .eq('following_user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(50)
      .returns<FollowRow[]>(),
    supabase
      .from('social_follows')
      .select('follower_user_id, following_user_id, created_at')
      .eq('follower_user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(50)
      .returns<FollowRow[]>(),
    supabase
      .from('feed_posts')
      .select('id, likes_count, content, created_at')
      .eq('user_id', targetUserId)
      .returns<Array<FeedPostRow & { likes_count: number }>>(),
    isUuid(currentUserId) && currentUserId !== targetUserId
      ? supabase
          .from('social_follows')
          .select('follower_user_id')
          .eq('follower_user_id', currentUserId)
          .eq('following_user_id', targetUserId)
          .maybeSingle<Pick<FollowRow, 'follower_user_id'>>()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const firstError = [
    followerCountResult.error,
    followingCountResult.error,
    followerRowsResult.error,
    followingRowsResult.error,
    ownPostsResult.error,
    isFollowingResult.error,
  ].find(Boolean);
  if (firstError) throw new Error(firstError.message);

  const ownPosts = ownPostsResult.data ?? [];
  const postIds = ownPosts.map((post) => post.id);
  const likesCount = ownPosts.reduce((sum, post) => sum + (post.likes_count ?? 0), 0);

  let likeRows: ReactionRow[] = [];
  if (postIds.length > 0) {
    const { data, error } = await supabase
      .from('feed_reactions')
      .select('post_id, user_id, created_at')
      .in('post_id', postIds)
      .order('created_at', { ascending: false })
      .limit(50)
      .returns<ReactionRow[]>();
    if (error) throw new Error(error.message);
    likeRows = data ?? [];
  }

  const profileIds = [
    ...(followerRowsResult.data ?? []).map((row) => row.follower_user_id),
    ...(followingRowsResult.data ?? []).map((row) => row.following_user_id),
    ...likeRows.map((row) => row.user_id),
  ];
  const summaries = await readUserSummaries(profileIds);
  const postsById = new Map(ownPosts.map((post) => [post.id, post]));

  return {
    counts: {
      followers: followerCountResult.count ?? 0,
      following: followingCountResult.count ?? 0,
      likes: likesCount,
    },
    lists: {
      followers: (followerRowsResult.data ?? [])
        .map((row) => buildFollowItem(row.follower_user_id, row.created_at, summaries, 'Started following you'))
        .filter((item): item is SocialListItem => Boolean(item)),
      following: (followingRowsResult.data ?? [])
        .map((row) => buildFollowItem(row.following_user_id, row.created_at, summaries, 'You are following'))
        .filter((item): item is SocialListItem => Boolean(item)),
      likes: likeRows
        .map((row): SocialListItem | null => {
          const summary = summaries.get(row.user_id);
          const post = postsById.get(row.post_id);
          if (!summary || !post) return null;
          const excerpt = post.content.length > 34 ? `${post.content.slice(0, 34)}...` : post.content;
          return {
            userId: summary.userId,
            name: summary.name,
            rankKey: summary.rankKey,
            time: formatRelativeTime(row.created_at),
            note: `Liked your post: "${excerpt}"`,
            postId: row.post_id,
          };
        })
        .filter((item): item is SocialListItem => Boolean(item)),
    },
    isFollowing: Boolean(isFollowingResult.data),
  };
}

export async function toggleSupabaseFollow(
  currentUserId: string,
  targetUserId: string,
): Promise<boolean> {
  if (!isSupabaseConfigured() || !isUuid(currentUserId) || !isUuid(targetUserId) || currentUserId === targetUserId) {
    return false;
  }

  const supabase = getSupabaseBrowserClient();
  const { data: existing, error: readError } = await supabase
    .from('social_follows')
    .select('follower_user_id')
    .eq('follower_user_id', currentUserId)
    .eq('following_user_id', targetUserId)
    .maybeSingle<Pick<FollowRow, 'follower_user_id'>>();

  if (readError) throw new Error(readError.message);

  if (existing) {
    const { error } = await supabase
      .from('social_follows')
      .delete()
      .eq('follower_user_id', currentUserId)
      .eq('following_user_id', targetUserId);
    if (error) throw new Error(error.message);
    return false;
  }

  const { error } = await supabase
    .from('social_follows')
    .insert({
      follower_user_id: currentUserId,
      following_user_id: targetUserId,
    });

  if (error) throw new Error(error.message);
  return true;
}

export async function readOtherHunterProfileData(
  targetUserId: string,
  currentUserId: string | null | undefined,
): Promise<OtherHunterProfileData | null> {
  if (!isSupabaseConfigured() || !isUuid(targetUserId)) {
    return null;
  }

  const supabase = getSupabaseBrowserClient();
  const [profileResult, progressionResult, trustResult, postsResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name')
      .eq('id', targetUserId)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('progression_state')
      .select('user_id, rank, level, strength, speed, stamina, discipline, streak_days')
      .eq('user_id', targetUserId)
      .maybeSingle<ProgressionRow>(),
    supabase
      .from('trust_badge_state')
      .select('tier')
      .eq('user_id', targetUserId)
      .maybeSingle<TrustBadgeRow>(),
    supabase
      .from('feed_posts')
      .select('id, content, likes_count, created_at')
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(10)
      .returns<FeedPostRow[]>(),
  ]);

  const firstError = [profileResult.error, progressionResult.error, trustResult.error, postsResult.error].find(Boolean);
  if (firstError) throw new Error(firstError.message);

  const profile = profileResult.data;
  const progression = progressionResult.data;
  if (!profile || !progression) return null;

  const rankKey = normalizeRank(progression.rank);
  const social = await readProfileSocialData(targetUserId, currentUserId).catch(() => EMPTY_SOCIAL_DATA);
  const posts: OtherHunterPost[] = (postsResult.data ?? []).map((post) => ({
    id: post.id,
    content: post.content,
    likes: post.likes_count,
    time: formatRelativeTime(post.created_at),
  }));

  const stats: StatBlock = {
    strength: progression.strength,
    speed: progression.speed,
    stamina: progression.stamina,
    discipline: progression.discipline,
  };

  return {
    userId: targetUserId,
    name: profile.name?.trim() || 'Hunter',
    rankKey,
    level: progression.level,
    title: RANK_TITLES[rankKey] ?? 'Hunter',
    stats,
    streakDays: progression.streak_days,
    trustBadge: trustResult.data?.tier ?? 'none',
    stealthMode: false,
    social,
    posts,
    isSelf: currentUserId === targetUserId,
  };
}
