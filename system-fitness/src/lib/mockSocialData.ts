import type { Rank } from '../domain/types';

export interface SocialListItem {
  name: string;
  rankKey: Rank;
  time: string;
  note: string;
}

export type SocialTab = 'followers' | 'following' | 'likes';

export const MOCK_SOCIAL_DATA: Record<SocialTab, SocialListItem[]> = {
  followers: [
    { name: 'Mira Sol', rankKey: 'A', time: '2h ago', note: 'Started following you' },
    { name: 'Zara Voss', rankKey: 'B', time: '1d ago', note: 'Started following you' },
    { name: 'Hunter_V9', rankKey: 'C', time: '2d ago', note: 'Started following you' },
    { name: 'IronKael', rankKey: 'D', time: '3d ago', note: 'Started following you' },
    { name: 'ShadowRun', rankKey: 'C', time: '5d ago', note: 'Started following you' },
  ],
  following: [
    { name: 'Apex_Zahn', rankKey: 'S', time: '1w ago', note: 'You are following' },
    { name: 'Mira Sol', rankKey: 'A', time: '2w ago', note: 'You are following' },
  ],
  likes: [
    { name: 'Mira Sol', rankKey: 'A', time: '1h ago', note: 'Liked your post: "B→A exam unlocked"' },
    { name: 'Hunter_V9', rankKey: 'C', time: '4h ago', note: 'Liked your post: "B→A exam unlocked"' },
    { name: 'IronKael', rankKey: 'D', time: '6h ago', note: 'Liked your post: "42 min upper body"' },
    { name: 'Zara Voss', rankKey: 'B', time: '1d ago', note: 'Liked your post: "42 min upper body"' },
  ],
};
