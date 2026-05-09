import type { SystemOverlayRepository } from '../domain/contracts';
import type { AchievementUnlock, SystemNotification } from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { mockSystemOverlayRepository } from './mockSystemOverlay';
import { buildDefaultAchievement, buildDefaultNotificationSeeds } from './systemOverlayDefaults';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type NotificationRow = {
  id: string;
  type: SystemNotification['type'];
  title: string | null;
  sub: string | null;
  message: string;
  icon: string | null;
  accent_color: string;
  detail_body: string | null;
  detail_stats: unknown;
  read: boolean;
  created_at: string;
};

type AchievementRow = {
  skill_name: string;
  description: string;
  effect: string;
  effect_value: string;
  created_at: string;
};

function formatRelativeTimestamp(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMinutes = Math.max(1, Math.floor(diffMs / (60 * 1000)));
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function normalizeDetailStats(value: unknown): Array<[string, string]> | undefined {
  if (!Array.isArray(value)) return undefined;
  const pairs = value.flatMap((entry) => {
    if (!Array.isArray(entry) || entry.length < 2) return [];
    const [label, statValue] = entry;
    if (typeof label !== 'string' || typeof statValue !== 'string') return [];
    return [[label, statValue] as [string, string]];
  });
  return pairs.length > 0 ? pairs : undefined;
}

function mapNotificationRow(row: NotificationRow): SystemNotification {
  return {
    id: row.id,
    type: row.type,
    title: row.title ?? undefined,
    sub: row.sub ?? undefined,
    message: row.message,
    icon: row.icon ?? undefined,
    timestamp: formatRelativeTimestamp(row.created_at),
    read: row.read,
    accentColor: row.accent_color,
    detailBody: row.detail_body ?? undefined,
    detailStats: normalizeDetailStats(row.detail_stats),
  };
}

function mapAchievementRow(row: AchievementRow): AchievementUnlock {
  return {
    skillName: row.skill_name,
    description: row.description,
    effect: row.effect,
    effectValue: row.effect_value,
  };
}

async function ensureOverlaySeeded(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const [notificationCount, achievementCount] = await Promise.all([
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    supabase
      .from('achievement_unlocks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
  ]);

  const firstError = [notificationCount.error, achievementCount.error].find(Boolean);
  if (firstError) {
    throw new Error(firstError.message);
  }

  if ((notificationCount.count ?? 0) === 0) {
    const now = Date.now();
    const notificationPayload = buildDefaultNotificationSeeds().map((seed) => ({
      user_id: userId,
      type: seed.type,
      title: seed.title,
      sub: seed.sub,
      message: seed.message,
      icon: seed.icon,
      accent_color: seed.accentColor,
      detail_body: seed.detailBody ?? null,
      detail_stats: seed.detailStats ?? [],
      read: false,
      created_at: new Date(now - seed.createdAtOffsetMs).toISOString(),
    }));

    const { error } = await supabase
      .from('notifications')
      .insert(notificationPayload);

    if (error) {
      throw new Error(error.message);
    }
  }

  if ((achievementCount.count ?? 0) === 0) {
    const achievement = buildDefaultAchievement();
    const { error } = await supabase
      .from('achievement_unlocks')
      .insert({
        user_id: userId,
        skill_name: achievement.skillName,
        description: achievement.description,
        effect: achievement.effect,
        effect_value: achievement.effectValue,
      });

    if (error) {
      throw new Error(error.message);
    }
  }
}

async function loadNotifications(userId: string): Promise<SystemNotification[]> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, title, sub, message, icon, accent_color, detail_body, detail_stats, read, created_at')
    .eq('user_id', userId)
    .is('dismissed_at', null)
    .order('created_at', { ascending: false })
    .returns<NotificationRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map(mapNotificationRow);
}

export const supabaseSystemOverlayRepository: SystemOverlayRepository = {
  async getNotifications(userId) {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.getNotifications(userId);
    }

    try {
      await ensureOverlaySeeded(userId);
      return await loadNotifications(userId);
    } catch {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.getNotifications(userId);
    }
  },

  async getLatestAchievement(userId) {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.getLatestAchievement(userId);
    }

    try {
      await ensureOverlaySeeded(userId);
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from('achievement_unlocks')
        .select('skill_name, description, effect, effect_value, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .returns<AchievementRow[]>();

      if (error) {
        throw new Error(error.message);
      }

      const row = data?.[0];
      return row ? mapAchievementRow(row) : null;
    } catch {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.getLatestAchievement(userId);
    }
  },

  async markNotificationRead(userId, notificationId) {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.markNotificationRead(userId, notificationId);
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)
      .eq('id', notificationId)
      .select('id')
      .single();

    if (error) {
      throw new Error(error.message);
    }
  },

  async dismissNotification(userId, notificationId) {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.dismissNotification(userId, notificationId);
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('notifications')
      .update({ dismissed_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('id', notificationId)
      .select('id')
      .single();

    if (error) {
      throw new Error(error.message);
    }
  },

  async clearNotifications(userId) {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockSystemOverlayRepository.clearNotifications(userId);
    }

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('notifications')
      .update({ dismissed_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('dismissed_at', null);

    if (error) {
      throw new Error(error.message);
    }
  },
};
