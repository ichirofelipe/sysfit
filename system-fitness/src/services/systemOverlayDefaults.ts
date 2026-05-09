import type { AchievementUnlock, SystemNotification } from '../domain/types';

export interface NotificationSeed {
  type: SystemNotification['type'];
  title: string;
  sub: string;
  message: string;
  accentColor: string;
  icon: string;
  detailBody?: string;
  detailStats?: Array<[string, string]>;
  createdAtOffsetMs: number;
}

export function buildDefaultNotificationSeeds(): NotificationSeed[] {
  return [
    {
      type: 'skill',
      title: 'Iron Body Unlocked',
      sub: 'Strength skill now available to equip',
      message: 'Your body has adapted to the system. Equip Iron Body to amplify future strength progress.',
      accentColor: '#00b8ff',
      icon: '\u2B21',
      detailBody:
        'Your body has begun adapting to the system pressure. Each session now contributes more efficiently to your strength path.',
      detailStats: [
        ['TYPE', 'Mechanical'],
        ['PATH', 'Strength'],
        ['STATUS', 'Ready'],
      ],
      createdAtOffsetMs: 2 * 60 * 1000,
    },
    {
      type: 'rank',
      title: 'Rank D Progress',
      sub: 'You are 74% toward the Rank C threshold',
      message: 'Your current mission output is moving you steadily toward Rank C promotion readiness.',
      accentColor: '#ffc040',
      icon: '\u25B2',
      createdAtOffsetMs: 60 * 60 * 1000,
    },
    {
      type: 'badge',
      title: '7-Day Streak',
      sub: 'Consistency badge earned - keep going',
      message: 'Seven straight training days logged. The system has marked your consistency.',
      accentColor: '#00ff88',
      icon: '\u25C8',
      createdAtOffsetMs: 3 * 60 * 60 * 1000,
    },
  ];
}

export function buildDefaultAchievement(): AchievementUnlock {
  return {
    skillName: 'Unbroken Will',
    description: '"Your consistency has been recognized by the system. This skill is now part of you."',
    effect: '+15% XP on all missions',
    effectValue: '+15% XP',
  };
}
