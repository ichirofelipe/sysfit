import type { Rank, StatBlock, TrustBadgeTier } from '../domain/types';

export type SocialTab = 'followers' | 'following' | 'likes';

export interface SocialListItem {
  userId: string;
  name: string;
  rankKey: Rank;
  time: string;
  note: string;
  postId?: string;
}

export interface ProfileSocialCounts {
  followers: number;
  following: number;
  likes: number;
}

export interface ProfileSocialData {
  counts: ProfileSocialCounts;
  lists: Record<SocialTab, SocialListItem[]>;
  isFollowing: boolean;
}

export interface OtherHunterPost {
  id: string;
  time: string;
  content: string;
  likes: number;
}

export interface OtherHunterProfileData {
  userId: string;
  name: string;
  rankKey: Rank;
  level: number;
  title: string;
  stats: StatBlock;
  streakDays: number;
  trustBadge: TrustBadgeTier;
  stealthMode: boolean;
  social: ProfileSocialData;
  posts: OtherHunterPost[];
  isSelf: boolean;
}

export const EMPTY_SOCIAL_DATA: ProfileSocialData = {
  counts: {
    followers: 0,
    following: 0,
    likes: 0,
  },
  lists: {
    followers: [],
    following: [],
    likes: [],
  },
  isFollowing: false,
};
