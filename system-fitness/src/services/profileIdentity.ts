import type { Rank } from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';

export interface HunterIdentity {
  userId: string;
  name?: string;
  rank?: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
}

type ProfileIdentityRow = {
  id: string;
  name: string | null;
  avatar_url: string | null;
  display_mode: string | null;
};

type ProgressionIdentityRow = {
  user_id: string;
  rank: string | null;
};

const RANKS: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch'];

function normalizeRank(value: unknown): Rank | undefined {
  return RANKS.includes(value as Rank) ? (value as Rank) : undefined;
}

export async function readHunterIdentities(userIds: Array<string | undefined | null>): Promise<Record<string, HunterIdentity>> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id && id !== 'guest')))];
  if (!isSupabaseConfigured() || ids.length === 0) return {};

  const supabase = getSupabaseBrowserClient();
  const [profilesResult, progressionResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name, avatar_url, display_mode')
      .in('id', ids)
      .returns<ProfileIdentityRow[]>(),
    supabase
      .from('progression_state')
      .select('user_id, rank')
      .in('user_id', ids)
      .returns<ProgressionIdentityRow[]>(),
  ]);

  if (profilesResult.error || progressionResult.error) return {};

  const ranks = new Map(
    (progressionResult.data ?? []).map((row) => [row.user_id, normalizeRank(row.rank)]),
  );

  return (profilesResult.data ?? []).reduce<Record<string, HunterIdentity>>((acc, row) => {
    acc[row.id] = {
      userId: row.id,
      name: row.name?.trim() || undefined,
      rank: ranks.get(row.id),
      avatarUrl: row.avatar_url ?? undefined,
      displayMode: row.display_mode === 'avatar' ? 'avatar' : 'rank',
    };
    return acc;
  }, {});
}
