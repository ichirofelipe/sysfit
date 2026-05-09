import type { SystemOverlayRepository } from '../domain/contracts';
import type { SystemNotification } from '../domain/types';
import { buildDefaultAchievement, buildDefaultNotificationSeeds } from './systemOverlayDefaults';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function formatRelativeTime(createdAtOffsetMs: number): string {
  const elapsedMs = createdAtOffsetMs;
  const elapsedMinutes = Math.max(1, Math.round(elapsedMs / (60 * 1000)));
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.round(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  const elapsedDays = Math.round(elapsedHours / 24);
  return `${elapsedDays}d ago`;
}

function buildMockNotifications(): SystemNotification[] {
  return buildDefaultNotificationSeeds().map((seed, index) => ({
    id: `notif-${index + 1}`,
    type: seed.type,
    title: seed.title,
    sub: seed.sub,
    message: seed.message,
    timestamp: formatRelativeTime(seed.createdAtOffsetMs),
    read: false,
    accentColor: seed.accentColor,
    icon: seed.icon,
    detailBody: seed.detailBody,
    detailStats: seed.detailStats,
  }));
}

export const mockSystemOverlayRepository: SystemOverlayRepository = {
  async getNotifications(_userId: string) {
    await delay(MOCK_DELAY);
    return buildMockNotifications();
  },

  async getLatestAchievement(_userId: string) {
    await delay(MOCK_DELAY);
    return buildDefaultAchievement();
  },

  async markNotificationRead(_userId: string, _notificationId: string) {
    await delay(MOCK_DELAY);
  },

  async dismissNotification(_userId: string, _notificationId: string) {
    await delay(MOCK_DELAY);
  },

  async clearNotifications(_userId: string) {
    await delay(MOCK_DELAY);
  },
};
