import type { SocialRepository } from '../domain/contracts';
import type { ClanProfile, ClanSummary, FriendProfile, LeaderboardEntry, LeaderboardPeriod, ShareCard } from '../domain/types';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const mockSocialRepository: SocialRepository = {
  async getClans(): Promise<ClanSummary[]> {
    await delay(MOCK_DELAY);
    return [
      { id: 'c1', name: 'Iron Republic', tag: 'IR', memberCount: 12, avgRank: 'B', focus: 'Strength focus', membership: 'open', accentColor: '#00b8ff' },
      { id: 'c2', name: 'Endurance Pack', tag: 'EP', memberCount: 8, avgRank: 'C', focus: 'Stamina focus', membership: 'open', accentColor: '#00ff88' },
      { id: 'c3', name: 'Apex Seekers', tag: 'AS', memberCount: 16, avgRank: 'A', focus: 'Elite only', membership: 'invite-only', accentColor: '#ffc040' },
    ];
  },

  async getMyClanSummary(): Promise<ClanSummary | null> {
    await delay(MOCK_DELAY);
    return null;
  },

  async getMyClanProfile(): Promise<ClanProfile | null> {
    await delay(MOCK_DELAY);
    return null;
  },

  async getClanProfile(clanId: string): Promise<ClanProfile> {
    await delay(MOCK_DELAY);
    return {
      id: clanId,
      name: 'Iron Republic',
      tag: 'IR',
      memberCount: 12,
      avgRank: 'B',
      focus: 'Strength focus',
      membership: 'open',
      accentColor: '#00b8ff',
      foundedDate: 'Mar 2025',
      leader: { name: 'Vex', rank: 'A' },
      weeklyGoal: { label: 'Collective 200 strength sessions', current: 144, target: 200 },
      topMembers: [
        { name: 'Vex', rank: 'A', sessions: 18 },
        { name: 'Kael', rank: 'B', sessions: 14 },
        { name: 'Mira', rank: 'B', sessions: 11 },
      ],
      weekRank: 8,
      clanRank: {
        tier: 'Company',
        xp: 3200,
        xpToNext: 3500,
        perks: ['+5% clan XP bonus', 'Custom clan tag color', 'Priority matchmaking'],
      },
    };
  },

  async joinClan(_clanId: string): Promise<void> {
    await delay(MOCK_DELAY);
  },

  async leaveClan(): Promise<void> {
    await delay(MOCK_DELAY);
  },

  async createClan(_name: string, _tag: string, _desc: string, _membership: 'open' | 'invite-only'): Promise<ClanProfile> {
    await delay(MOCK_DELAY);
    return {
      id: 'new-clan',
      name: _name,
      tag: _tag,
      memberCount: 1,
      avgRank: 'E',
      focus: 'General',
      membership: _membership,
      accentColor: '#993556',
      foundedDate: 'Apr 2026',
      leader: { name: 'Hunter', rank: 'E' },
      weeklyGoal: { label: 'Complete 10 sessions', current: 0, target: 10 },
      topMembers: [{ name: 'Hunter', rank: 'E', sessions: 0 }],
      weekRank: 0,
    };
  },

  async getLeaderboard(_period: LeaderboardPeriod): Promise<LeaderboardEntry[]> {
    await delay(MOCK_DELAY);
    return [
      { rank: 1, name: 'Vex', hunterRank: 'A', score: 3210 },
      { rank: 2, name: 'Mira', hunterRank: 'B', score: 2840 },
      { rank: 3, name: 'Taro', hunterRank: 'B', score: 2420 },
      { rank: 4, name: 'Sola', hunterRank: 'B', score: 2180 },
      { rank: 17, name: 'Kael (you)', hunterRank: 'B', score: 1344, isCurrentUser: true },
      { rank: 18, name: 'Rex', hunterRank: 'B', score: 1280 },
    ];
  },

  async getFriendProfile(_userId: string): Promise<FriendProfile> {
    await delay(MOCK_DELAY);
    return {
      userId: _userId,
      name: 'Vex',
      rank: 'A',
      level: 52,
      title: 'Iron Sovereign',
      stats: { strength: 88, speed: 76, stamina: 91, discipline: 82 },
      streakDays: 83,
      recentActivity: [
        { label: 'Upper body session', time: '2h ago' },
        { label: 'Mission completed', time: 'Yesterday' },
        { label: 'Streak - 83 days', time: 'Active', color: '#00ff88' },
      ],
    };
  },

  async getShareCard(_userId: string): Promise<ShareCard> {
    await delay(MOCK_DELAY);
    return {
      name: 'Kael',
      rank: 'B',
      title: 'Relentless',
      stats: { strength: 74, stamina: 79 },
      streakDays: 47,
    };
  },
};
