import { getLocalMissionWeekKey } from './sessionPersistence';
import type { SocialRepository } from '../domain/contracts';
import type {
  ClanMembership,
  ClanProfile,
  ClanRank,
  ClanRankTier,
  ClanSummary,
  FriendProfile,
  LeaderboardEntry,
  LeaderboardPeriod,
  Rank,
  ShareCard,
} from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { mockSocialRepository } from './mockSocial';
import { readHunterIdentities } from './profileIdentity';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

type ClanRow = {
  id: string;
  name: string;
  tag: string;
  description: string;
  focus: string;
  membership: ClanMembership;
  emblem?:number;
  accent_color: string;
  leader_user_id: string | null;
  leader_name: string;
  leader_rank: string;
  week_rank: number;
  weekly_goal_label: string;
  weekly_goal_current: number;
  weekly_goal_target: number;
  clan_rank_tier: ClanRankTier | null;
  clan_rank_xp: number | null;
  clan_rank_xp_to_next: number | null;
  clan_rank_perks: unknown;
  created_at: string;
};

type ClanMemberRow = {
  contribution_week?: string | null;
  clan_id: string;
  user_id: string | null;
  display_name: string;
  hunter_rank: string;
  sessions: number;
  is_leader: boolean;
  is_vice_president: boolean;
};

type ProfileRow = {
  id: string;
  name: string;
};

type ProgressionRow = {
  user_id: string;
  rank: string;
  level: number;
  xp: number;
  strength: number;
  speed: number;
  stamina: number;
  discipline: number;
  streak_days: number;
};

type SessionRunRow = {
  user_id: string;
  awarded_xp: number;
  sqs: number;
  workout_type: string;
  created_at: string;
};

type CreateClanRpcRow = {
  clan_id: string;
  remaining_coins: number;
};

function normalizeRank(value: unknown): Rank {
  return RANK_ORDER.includes(value as Rank) ? (value as Rank) : 'E';
}

function rankToScore(rank: Rank): number {
  return RANK_ORDER.indexOf(rank);
}

function scoreToRank(score: number): Rank {
  const bounded = Math.max(0, Math.min(RANK_ORDER.length - 1, Math.round(score)));
  return RANK_ORDER[bounded] ?? 'E';
}

function normalizeRpcError(message: string): string {
  const cleaned = message.replace(/^ERROR:\s*/i, '').trim();
  return cleaned || 'Unable to complete clan action.';
}

function formatMonthYear(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function formatRelativeTime(iso: string): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return 'Recently';

  const diffMs = Math.max(0, Date.now() - time);
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays}d ago`;
}

function formatWorkoutLabel(workoutType: string): string {
  return workoutType
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function buildClanRank(row: ClanRow): ClanRank | undefined {
  if (!row.clan_rank_tier || row.clan_rank_xp == null || row.clan_rank_xp_to_next == null) {
    return undefined;
  }

  const perks = Array.isArray(row.clan_rank_perks)
    ? row.clan_rank_perks.filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.trim())
    : [];

  return {
    tier: row.clan_rank_tier,
    xp: row.clan_rank_xp,
    xpToNext: row.clan_rank_xp_to_next,
    perks,
  };
}

function computeAvgRank(leaderRank: Rank, members: ClanMemberRow[]): Rank {
  const ranks = members.length > 0 ? members.map((member) => normalizeRank(member.hunter_rank)) : [leaderRank];
  const avg = ranks.reduce((sum, rank) => sum + rankToScore(rank), 0) / Math.max(1, ranks.length);
  return scoreToRank(avg);
}

function mapClanSummary(row: ClanRow, members: ClanMemberRow[]): ClanSummary {
  const leaderRank = normalizeRank(row.leader_rank);
  return {
    id: row.id,
    name: row.name,
    tag: row.tag,
    memberCount: members.length,
    avgRank: computeAvgRank(leaderRank, members),
    focus: row.focus,
    membership: row.membership,
    accentColor: row.accent_color,
    emblem:row.emblem??4+row.name.charCodeAt(0)%8,
    leaderId:row.leader_user_id??undefined,
  };
}

function mapClanProfile(row: ClanRow, members: ClanMemberRow[]): ClanProfile {
  const summary = mapClanSummary(row, members);
  const sortedMembers = [...members].sort((a, b) => b.sessions - a.sessions);
  const leaderMember = members.find((member) => member.is_leader) ?? null;
  const weeklySessions = members.reduce((sum, member) => sum + member.sessions, 0);

  return {
    ...summary,
    foundedDate: formatMonthYear(row.created_at),
    leader: {
      name: leaderMember?.display_name ?? row.leader_name,
      rank: leaderMember ? normalizeRank(leaderMember.hunter_rank) : normalizeRank(row.leader_rank),
    },
    weeklyGoal: {
      label: row.weekly_goal_label,
      current: weeklySessions,
      target: row.weekly_goal_target,
    },
    topMembers: sortedMembers.map((member) => ({
      userId: member.user_id ?? undefined,
      name: member.display_name,
      rank: normalizeRank(member.hunter_rank),
      sessions: member.sessions,
      isLeader: member.is_leader,
      isVicePresident: member.is_vice_president,
    })),
    weekRank: row.week_rank,
    clanRank: buildClanRank(row),
  };
}

async function attachClanProfileIdentities(profile: ClanProfile): Promise<ClanProfile> {
  const [identities, total] = await Promise.all([
    readHunterIdentities(profile.topMembers.map((member) => member.userId)),
    getSupabaseBrowserClient().rpc('clan_training_total', {team_id:profile.id}),
  ]);
  if(total.error || !Number.isInteger(total.data))throw new Error('Clan training total unavailable.');
  return {
    ...profile,
    weeklyGoal: {...profile.weeklyGoal, current:total.data},
    topMembers: profile.topMembers.map((member) => {
      const identity = member.userId ? identities[member.userId] : undefined;
      return {
        ...member,
        name: identity?.name ?? member.name,
        rank: identity?.rank ?? member.rank,
        avatarUrl: identity?.avatarUrl,
        displayMode: identity?.displayMode,
      };
    }),
  };
}

async function readMyClan(userId: string) {
  const { data, error } = await getSupabaseBrowserClient().from('clan_members')
    .select('clan_id').eq('user_id',userId).maybeSingle<{clan_id:string}>();
  if (error) throw error;
  if (!data) return null;
  const {clans,members}=await readClanRows(data.clan_id);
  if (!clans.length || !members.some(member=>member.user_id===userId)) return null;
  return {clan:clans[0],members};
}

async function readClanRows(team?: string) {
  const supabase = getSupabaseBrowserClient();
  const clans = supabase
      .from('clans')
      .select([
        'id',
        'name',
        'tag',
        'description',
        'focus',
        'membership',
        'accent_color',
        'emblem',
        'leader_user_id',
        'leader_name',
        'leader_rank',
        'week_rank',
        'weekly_goal_label',
        'weekly_goal_current',
        'weekly_goal_target',
        'clan_rank_tier',
        'clan_rank_xp',
        'clan_rank_xp_to_next',
        'clan_rank_perks',
        'created_at',
      ].join(', '))
      .order('week_rank', { ascending: true });
  const members = supabase
      .from('clan_members')
      .select('clan_id, user_id, display_name, hunter_rank, sessions, is_leader, is_vice_president, contribution_week')
      .order('sessions', { ascending: false });
  if (team) {
    clans.eq('id',team);
    members.eq('clan_id',team);
  }
  const [clansResult, membersResult] = await Promise.all([
    clans.returns<ClanRow[]>(),
    members.returns<ClanMemberRow[]>(),
  ]);

  if (clansResult.error) throw new Error(clansResult.error.message);
  if (membersResult.error) throw new Error(membersResult.error.message);

  return {
    clans: clansResult.data ?? [],
    members: (membersResult.data ?? []).filter(member=>member.user_id).map(member => ({
      ...member, sessions: member.contribution_week === getLocalMissionWeekKey() ? member.sessions : 0,
    })),
  };
}

async function resolveFriendIdentity(identifier: string) {
  const supabase = getSupabaseBrowserClient();
  const byId = await supabase
    .from('hunter_directory')
    .select('id, name')
    .eq('id', identifier)
    .maybeSingle<ProfileRow>();

  if (byId.error) {
    throw new Error(byId.error.message);
  }

  if (byId.data) {
    return byId.data;
  }

  const byName = await supabase
    .from('hunter_directory')
    .select('id, name')
    .eq('name', identifier)
    .maybeSingle<ProfileRow>();

  if (byName.error) {
    throw new Error(byName.error.message);
  }

  return byName.data;
}

export const supabaseSocialRepository: SocialRepository = {
  async getClans(): Promise<ClanSummary[]> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getClans();
    }

    try {
      const { clans, members } = await readClanRows();
      return clans.map((clan) => mapClanSummary(clan, members.filter((member) => member.clan_id === clan.id)));
    } catch {
      throw new Error('Unable to load clans.');
    }
  },

  async getMyClanSummary(): Promise<ClanSummary | null> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getMyClanSummary();
    }

    const currentUser = useAuthStore.getState().currentUser;
    if (!currentUser) return null;

    try {
      const mine=await readMyClan(currentUser.id);
      return mine ? mapClanSummary(mine.clan,mine.members) : null;
    } catch {
      throw new Error('Unable to load clans.');
    }
  },

  async getMyClanProfile(): Promise<ClanProfile | null> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getMyClanProfile();
    }

    const currentUser = useAuthStore.getState().currentUser;
    if (!currentUser) return null;

    try {
      const mine=await readMyClan(currentUser.id);
      return mine ? attachClanProfileIdentities(mapClanProfile(mine.clan,mine.members)) : null;
    } catch {
      throw new Error('Unable to load clans.');
    }
  },

  async getClanProfile(clanId: string): Promise<ClanProfile> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getClanProfile(clanId);
    }

    try {
      const { clans, members } = await readClanRows(clanId);
      const clan = clans.find((entry) => entry.id === clanId);
      if (!clan) {
        throw new Error('Clan not found.');
      }
      return attachClanProfileIdentities(mapClanProfile(clan, members.filter((member) => member.clan_id === clan.id)));
    } catch {
      throw new Error('Unable to load clan profile.');
    }
  },

  async joinClan(clanId: string): Promise<void> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.joinClan(clanId);
    }

    const currentUser = useAuthStore.getState().currentUser;
    if (!currentUser) {
      throw new Error('You need to be signed in to join a clan.');
    }

    const joinClient = getSupabaseBrowserClient();
    const joinResult = await joinClient.rpc('join_clan_checked', { p_clan_id: clanId });
    if (joinResult.error) throw new Error(normalizeRpcError(joinResult.error.message));
    return;

  },

  async createClan(name: string, tag: string, description: string, membership: ClanMembership): Promise<ClanProfile> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.createClan(name, tag, description, membership);
    }

    const currentUser = useAuthStore.getState().currentUser;
    if (!currentUser) {
      throw new Error('You need to be signed in to create a clan.');
    }

    const createClient = getSupabaseBrowserClient();
    const createResult = await createClient
      .rpc('create_clan_with_cost', {
        p_name: name,
        p_tag: tag,
        p_description: description,
        p_membership: membership,
      })
      .returns<CreateClanRpcRow[]>();

    if (createResult.error) throw new Error(normalizeRpcError(createResult.error.message));

    const createdRows = createResult.data as CreateClanRpcRow[] | null;
    const createdClanId = createdRows?.[0]?.clan_id;
    if (!createdClanId) {
      throw new Error('Clan creation completed without a clan id.');
    }

    return supabaseSocialRepository.getClanProfile(createdClanId);

  },

  async leaveClan(): Promise<void> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.leaveClan();
    }

    const currentUser = useAuthStore.getState().currentUser;
    if (!currentUser) {
      throw new Error('You need to be signed in to leave a clan.');
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.rpc('leave_clan_checked');
    if (error) throw new Error(normalizeRpcError(error.message));
  },

  async getLeaderboard(period: LeaderboardPeriod): Promise<LeaderboardEntry[]> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getLeaderboard(period);
    }

    const {data,error}=await getSupabaseBrowserClient().rpc('hunter_standings',{period_key:period});
    if(error || !Array.isArray(data)) throw new Error('Standings unavailable');
    return data;
  },

  async getFriendProfile(userId: string): Promise<FriendProfile> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      throw new Error('Hunter unavailable or private.');
    }

    try {
      const resolved = await resolveFriendIdentity(userId);
      if (!resolved) {
        throw new Error('Hunter unavailable or private.');
      }

      const supabase = getSupabaseBrowserClient();
      const [progressionResult, runsResult] = await Promise.all([
        supabase
          .from('hunter_directory')
          .select('user_id, rank, level, xp, strength, speed, stamina, discipline, streak_days')
          .eq('user_id', resolved.id)
          .maybeSingle<ProgressionRow>(),
        supabase
          .from('session_runs')
          .select('user_id, awarded_xp, sqs, workout_type, created_at')
          .eq('user_id', resolved.id)
          .order('created_at', { ascending: false })
          .limit(3)
          .returns<SessionRunRow[]>(),
      ]);

      if (progressionResult.error) throw new Error(progressionResult.error.message);
      if (runsResult.error) throw new Error(runsResult.error.message);

      const progression = progressionResult.data;
      if (!progression) {
        throw new Error('Hunter unavailable or private.');
      }

      const rank = normalizeRank(progression.rank);
      const recentActivity: FriendProfile['recentActivity'] = (runsResult.data ?? []).map((run) => ({
        label: `${formatWorkoutLabel(run.workout_type)} session`,
        time: formatRelativeTime(run.created_at),
      }));

      recentActivity.push({
        label: `Streak - ${progression.streak_days} days`,
        time: 'Active',
        color: '#00ff88',
      });

      return {
        userId: resolved.id,
        name: resolved.name,
        rank,
        level: progression.level,
        title: RANK_TITLES[rank] ?? 'Hunter',
        stats: {
          strength: progression.strength,
          speed: progression.speed,
          stamina: progression.stamina,
          discipline: progression.discipline,
        },
        streakDays: progression.streak_days,
        recentActivity: recentActivity.slice(0, 3),
      };
    } catch {
      await delay(MOCK_DELAY);
      throw new Error('Hunter unavailable or private.');
    }
  },

  async getShareCard(userId: string): Promise<ShareCard> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      throw new Error('Hunter unavailable or private.');
    }

    try {
      const resolved = await resolveFriendIdentity(userId);
      if (!resolved) throw new Error('Hunter unavailable');
      const {id:targetId,name:targetName}=resolved;
      const supabase = getSupabaseBrowserClient();

      const { data, error } = await supabase
        .from('hunter_directory')
        .select('user_id, rank, level, xp, strength, speed, stamina, discipline, streak_days')
        .eq('user_id', targetId)
        .maybeSingle<ProgressionRow>();

      if (error) throw new Error(error.message);
      if (!data) {
        throw new Error('Hunter unavailable or private.');
      }

      const rank = normalizeRank(data.rank);
      return {
        name: targetName,
        rank,
        title: RANK_TITLES[rank] ?? 'Hunter',
        stats: {
          strength: data.strength,
          stamina: data.stamina,
        },
        streakDays: data.streak_days,
      };
    } catch {
      await delay(MOCK_DELAY);
      throw new Error('Hunter unavailable or private.');
    }
  },
};
