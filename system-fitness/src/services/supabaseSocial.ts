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
  clan_id: string;
  user_id: string | null;
  display_name: string;
  hunter_rank: string;
  sessions: number;
  is_leader: boolean;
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
      current: weeklySessions || row.weekly_goal_current,
      target: row.weekly_goal_target,
    },
    topMembers: sortedMembers.map((member) => ({
      userId: member.user_id ?? undefined,
      name: member.display_name,
      rank: normalizeRank(member.hunter_rank),
      sessions: member.sessions,
      isLeader: member.is_leader,
    })),
    weekRank: row.week_rank,
    clanRank: buildClanRank(row),
  };
}

async function attachClanProfileIdentities(profile: ClanProfile): Promise<ClanProfile> {
  const identities = await readHunterIdentities(profile.topMembers.map((member) => member.userId));
  return {
    ...profile,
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

function buildLeaderboardScore(entry: Pick<ProgressionRow, 'level' | 'xp' | 'strength' | 'speed' | 'stamina' | 'discipline'>): number {
  return (entry.level * 1000)
    + entry.xp
    + entry.strength * 8
    + entry.speed * 6
    + entry.stamina * 7
    + entry.discipline * 5;
}

function buildWeeklyScore(runs: SessionRunRow[]): number {
  return runs.reduce((sum, run) => sum + run.awarded_xp + Math.round(run.sqs * 0.5), 0);
}

function currentWeekStartIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const start = new Date(now);
  start.setDate(now.getDate() + diff);
  start.setHours(0, 0, 0, 0);
  return start.toISOString();
}

async function readClanRows() {
  const supabase = getSupabaseBrowserClient();
  const [clansResult, membersResult] = await Promise.all([
    supabase
      .from('clans')
      .select([
        'id',
        'name',
        'tag',
        'description',
        'focus',
        'membership',
        'accent_color',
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
      .order('week_rank', { ascending: true })
      .returns<ClanRow[]>(),
    supabase
      .from('clan_members')
      .select('clan_id, user_id, display_name, hunter_rank, sessions, is_leader')
      .order('sessions', { ascending: false })
      .returns<ClanMemberRow[]>(),
  ]);

  if (clansResult.error) throw new Error(clansResult.error.message);
  if (membersResult.error) throw new Error(membersResult.error.message);

  return {
    clans: clansResult.data ?? [],
    members: membersResult.data ?? [],
  };
}

async function getCurrentUserSummary() {
  const currentUser = useAuthStore.getState().currentUser;
  if (!currentUser) return null;

  const supabase = getSupabaseBrowserClient();
  const [profileResult, progressionResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name')
      .eq('id', currentUser.id)
      .maybeSingle<ProfileRow>(),
    supabase
      .from('progression_state')
      .select('user_id, rank, level, xp, strength, speed, stamina, discipline, streak_days')
      .eq('user_id', currentUser.id)
      .maybeSingle<ProgressionRow>(),
  ]);

  if (profileResult.error) throw new Error(profileResult.error.message);
  if (progressionResult.error) throw new Error(progressionResult.error.message);

  return {
    id: currentUser.id,
    name: profileResult.data?.name?.trim() || currentUser.name || 'Hunter',
    rank: normalizeRank(progressionResult.data?.rank),
  };
}

async function resolveFriendIdentity(identifier: string) {
  const supabase = getSupabaseBrowserClient();
  const byId = await supabase
    .from('profiles')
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
    .from('profiles')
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
      return [];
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
      const { clans, members } = await readClanRows();
      const membership = members.find((member) => member.user_id === currentUser.id);
      const clan = membership ? clans.find((entry) => entry.id === membership.clan_id) : undefined;
      return clan ? mapClanSummary(clan, members.filter((member) => member.clan_id === clan.id)) : null;
    } catch {
      return null;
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
      const { clans, members } = await readClanRows();
      const membership = members.find((member) => member.user_id === currentUser.id);
      const clan = membership ? clans.find((entry) => entry.id === membership.clan_id) : undefined;
      if (!clan) return null;
      return attachClanProfileIdentities(mapClanProfile(clan, members.filter((member) => member.clan_id === clan.id)));
    } catch {
      return null;
    }
  },

  async getClanProfile(clanId: string): Promise<ClanProfile> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getClanProfile(clanId);
    }

    try {
      const { clans, members } = await readClanRows();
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
    /*

    // ── Rank gate: Rank A+ required (GDD v7 Section 11) ──
    const supabase = getSupabaseBrowserClient();
    const leaderName = currentUserSummary?.name ?? currentUser.name ?? 'Hunter';
    const leaderRank = currentUserSummary?.rank ?? 'E';
    const leaderRankIndex = RANK_ORDER.indexOf(normalizeRank(leaderRank));
    const rankAIndex = RANK_ORDER.indexOf('A');

    if (leaderRankIndex < rankAIndex) {
      throw new Error(`Rank A required to create a clan. Your current rank is ${leaderRank}.`);
    }

    // ── Trust badge gate: Silver+ required (GDD v7) ──
    // Trust badge check is deferred until trust service is fully wired.
    // For now, the rank gate is the primary enforcement.

    const clanId = `clan-${Date.now().toString(36)}`;
    const normalizedName = name.trim() || 'New Clan';
    const normalizedTag = (tag.trim().toUpperCase() || 'NEW').slice(0, 4);
    const normalizedDescription = description.trim() || 'A newly founded clan.';
    const joinedAt = new Date().toISOString();

    const supabase = getSupabaseBrowserClient();

    const { error: insertClanError } = await supabase
      .from('clans')
      .insert({
        id: clanId,
        name: normalizedName,
        tag: normalizedTag,
        description: normalizedDescription,
        focus: 'General',
        membership,
        accent_color: '#ff3a5c',
        leader_user_id: currentUser.id,
        leader_name: leaderName,
        leader_rank: leaderRank,
        week_rank: 0,
        weekly_goal_label: 'Complete 10 sessions',
        weekly_goal_current: 0,
        weekly_goal_target: 10,
        clan_rank_tier: 'Patrol',
        clan_rank_xp: 0,
        clan_rank_xp_to_next: 500,
        clan_rank_perks: ['Clan chat room', 'Weekly clan goal tracker'],
        created_at: joinedAt,
      });

    if (insertClanError) throw new Error(insertClanError.message);

    const { error: deleteMembershipError } = await supabase
      .from('clan_members')
      .delete()
      .eq('user_id', currentUser.id);

    if (deleteMembershipError) throw new Error(deleteMembershipError.message);

    const { error: insertMemberError } = await supabase
      .from('clan_members')
      .insert({
        clan_id: clanId,
        user_id: currentUser.id,
        display_name: leaderName,
        hunter_rank: leaderRank,
        sessions: 0,
        is_leader: true,
        joined_at: joinedAt,
      });

    if (insertMemberError) throw new Error(insertMemberError.message);

    const { error: progressionError } = await supabase
      .from('progression_state')
      .update({ has_interacted_with_clan: true })
      .eq('user_id', currentUser.id);

    if (progressionError) throw new Error(progressionError.message);

    return supabaseSocialRepository.getClanProfile(clanId);
    */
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

    try {
      const currentUser = useAuthStore.getState().currentUser;
      const supabase = getSupabaseBrowserClient();

      if (period === 'weekly') {
        const { data: runs, error: runError } = await supabase
          .from('session_runs')
          .select('user_id, awarded_xp, sqs, workout_type, created_at')
          .gte('created_at', currentWeekStartIso())
          .returns<SessionRunRow[]>();

        if (runError) throw new Error(runError.message);

        const groupedRuns = new Map<string, SessionRunRow[]>();
        for (const run of runs ?? []) {
          const list = groupedRuns.get(run.user_id) ?? [];
          list.push(run);
          groupedRuns.set(run.user_id, list);
        }

        const userIds = [...groupedRuns.keys()];
        if (userIds.length === 0) {
          return [];
        }

        const [profilesResult, progressionResult] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, name')
            .in('id', userIds)
            .returns<ProfileRow[]>(),
          supabase
            .from('progression_state')
            .select('user_id, rank, level, xp, strength, speed, stamina, discipline, streak_days')
            .in('user_id', userIds)
            .returns<ProgressionRow[]>(),
        ]);

        if (profilesResult.error) throw new Error(profilesResult.error.message);
        if (progressionResult.error) throw new Error(progressionResult.error.message);

        const profilesById = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
        const progressionById = new Map((progressionResult.data ?? []).map((row) => [row.user_id, row]));

        const entries: LeaderboardEntry[] = [];
        userIds.forEach((userId) => {
          const profile = profilesById.get(userId);
          const progression = progressionById.get(userId);
          if (!profile || !progression) return;
          entries.push({
            rank: 0,
            name: profile.name,
            hunterRank: normalizeRank(progression.rank),
            score: buildWeeklyScore(groupedRuns.get(userId) ?? []),
            isCurrentUser: currentUser?.id === userId,
          });
        });

        return entries
          .sort((a, b) => b.score - a.score)
          .map((entry, index) => ({ ...entry, rank: index + 1 }));
      }

      const currentUserSummary = await getCurrentUserSummary();
      const progressionQuery = supabase
        .from('progression_state')
        .select('user_id, rank, level, xp, strength, speed, stamina, discipline, streak_days');

      const progressionResult = period === 'by-rank' && currentUserSummary
        ? await progressionQuery.eq('rank', currentUserSummary.rank).returns<ProgressionRow[]>()
        : await progressionQuery.returns<ProgressionRow[]>();

      if (progressionResult.error) throw new Error(progressionResult.error.message);

      const progressionRows = progressionResult.data ?? [];
      const userIds = progressionRows.map((row) => row.user_id);

      if (userIds.length === 0) {
        return [];
      }

      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, name')
        .in('id', userIds)
        .returns<ProfileRow[]>();

      if (profilesError) throw new Error(profilesError.message);

      const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

      const entries: LeaderboardEntry[] = [];
      progressionRows.forEach((row) => {
        const profile = profilesById.get(row.user_id);
        if (!profile) return;
        entries.push({
          rank: 0,
          name: profile.name,
          hunterRank: normalizeRank(row.rank),
          score: buildLeaderboardScore(row),
          isCurrentUser: currentUser?.id === row.user_id,
        });
      });

      return entries
        .sort((a, b) => b.score - a.score)
        .map((entry, index) => ({ ...entry, rank: index + 1 }));
    } catch {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getLeaderboard(period);
    }
  },

  async getFriendProfile(userId: string): Promise<FriendProfile> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getFriendProfile(userId);
    }

    try {
      const resolved = await resolveFriendIdentity(userId);
      if (!resolved) {
        return mockSocialRepository.getFriendProfile(userId);
      }

      const supabase = getSupabaseBrowserClient();
      const [progressionResult, runsResult] = await Promise.all([
        supabase
          .from('progression_state')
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
        return mockSocialRepository.getFriendProfile(userId);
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
      return mockSocialRepository.getFriendProfile(userId);
    }
  },

  async getShareCard(userId: string): Promise<ShareCard> {
    if (!isSupabaseConfigured()) {
      await delay(MOCK_DELAY);
      return mockSocialRepository.getShareCard(userId);
    }

    try {
      const resolved = await resolveFriendIdentity(userId);
      const currentUser = useAuthStore.getState().currentUser;
      const targetId = resolved?.id ?? currentUser?.id ?? userId;
      const targetName = resolved?.name ?? currentUser?.name ?? 'Hunter';
      const supabase = getSupabaseBrowserClient();

      const { data, error } = await supabase
        .from('progression_state')
        .select('user_id, rank, level, xp, strength, speed, stamina, discipline, streak_days')
        .eq('user_id', targetId)
        .maybeSingle<ProgressionRow>();

      if (error) throw new Error(error.message);
      if (!data) {
        return mockSocialRepository.getShareCard(userId);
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
      return mockSocialRepository.getShareCard(userId);
    }
  },
};
