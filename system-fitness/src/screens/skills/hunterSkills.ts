import { MECHANICAL_SKILLS } from '../../lib/mechanicalSkills';
import { computeIdentitySkillProgress } from '../../lib/formulas';
import type { readProgression } from '../../services/sessionPersistence';

export function hunterSkills(progress:ReturnType<typeof readProgression>) {
  const identities=computeIdentitySkillProgress({ ...progress, totalSessions:progress.totalSessionsCompleted });
  return [
    ...MECHANICAL_SKILLS.map(skill=>({
      id:skill.id, name:skill.name, path:skill.path, description:skill.effect,
      unlocked:progress.level>=skill.level, percent:0,
    })),
    ...identities.filter(skill=>skill.isVisible || progress.equippedSkillIds.includes(skill.skillId)).map(skill=>({
      id:skill.skillId, name:skill.skillName, path:'Identity',
      description:!skill.isUnlocked ? skill.unlockConditionLabel :
        skill.skillId==='stealth' ? 'Hide your shared stats listing. Posts and messages stay visible.' :
        skill.skillId==='analyst' ? 'Detailed training analytics unlocked.' :
        'Display this identity on your hunter profile.',
      unlocked:skill.isUnlocked, percent:skill.progressPercent,
    })),
  ];
}
