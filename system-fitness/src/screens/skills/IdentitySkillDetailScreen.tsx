import { useNavigate, useParams } from 'react-router-dom';
import { AppShell, CornerBrackets, ScanLines, SkillBadge, OrnateCard } from '../../components';
import { computeIdentitySkillProgress } from '../../lib/formulas';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import styles from './IdentitySkillDetailScreen.module.css';

const IDENTITY_META: Record<string, { color: string; flavor: string }> = {
  stealth: { color: '#00b8ff', flavor: 'A silent profile the system cannot fully expose.' },
  analyst: { color: '#ffc040', flavor: 'A perception shift that turns raw output into insight.' },
  'iron-specialist': { color: '#ff3a5c', flavor: 'A forged identity built through repetition and pressure.' },
  'endurance-monk': { color: '#00ff88', flavor: 'Discipline refined until it becomes its own aura.' },
  wanderer: { color: '#c8d0ff', flavor: 'Distance changes the shape of a hunter.' },
  phantom: { color: '#b060ff', flavor: 'The night leaves a signature the day cannot replicate.' },
};

export function IdentitySkillDetailScreen() {
  const { skillId } = useParams<{ skillId: string }>();
  const navigate = useNavigate();
  const progression = readProgression();
  const skills = computeIdentitySkillProgress({
    totalSessions: progression.totalSessionsCompleted,
    sessionsByType: progression.sessionsByType,
    highSqsSessionCount: progression.highSqsSessionCount,
    hasInteractedWithClan: progression.hasInteractedWithClan,
    streakDays: progression.streakDays,
    rank: progression.rank as Rank,
    sessionLocations: progression.sessionLocations ?? [],
    justRightStreak: progression.justRightStreak ?? 0,
    nightSessionCount: progression.nightSessionCount ?? 0,
  });
  const skill = skills.find((entry) => entry.skillId === skillId);

  if (!skill) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <div className={styles.notFound}>
            <p className={styles.notFoundText}>// Skill not found</p>
            <button className={styles.backBtn} onClick={() => navigate('/skill-tree')} type="button">
              {'<-'} Back to skill tree
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  const meta = IDENTITY_META[skill.skillId] ?? { color: '#6a7aaa', flavor: 'This identity remains undefined.' };
  const isUnlocked = skill.isUnlocked;
  const pct = Math.round(skill.progressPercent);
  const isAwakening = !isUnlocked && pct >= 70;
  const color = isUnlocked ? meta.color : isAwakening ? '#ffc040' : '#6a7aaa';

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.content}>
          <button className={styles.backBtn} onClick={() => navigate('/skill-tree')} type="button">
            {'<-'} Identity skills
          </button>

          <p className={styles.sysTag} style={{ color }}>
            {'\u25A0'} IDENTITY SKILL
          </p>

          <OrnateCard accent={color}>
            <div className={styles.heroCard}>
              <div className={styles.badgeWrap}>
                <SkillBadge skillId={skill.skillId} color={color} size="lg" locked={!isUnlocked} />
              </div>
              <div className={styles.heroCopy}>
                <h1 className={styles.skillName} style={{ color }}>{skill.skillName}</h1>
                <p className={styles.flavorText}>{meta.flavor}</p>
                <span className={`${styles.stateChip} ${isUnlocked ? styles.stateUnlocked : styles.stateLocked}`} style={isUnlocked ? { color, borderColor: `${color}50` } : undefined}>
                  {isUnlocked ? 'UNLOCKED' : isAwakening ? 'AWAKENING' : 'LOCKED'}
                </span>
              </div>
            </div>
          </OrnateCard>

          <OrnateCard accent={color}>
            <div className={styles.section}>
              <div className={styles.sectionLabel} style={{ color }}>
                <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Identity resonance
              </div>
              <div className={styles.progressHeader}>
                <span className={styles.progressLabel}>Awakening level</span>
                <span className={styles.progressPct} style={{ color }}>{pct}%</span>
              </div>
              <div className={styles.progressTrack}>
                <div className={styles.progressFill} style={{ width: `${pct}%`, background: color }} />
              </div>
              <p className={styles.sectionText}>
                {isUnlocked
                  ? 'This identity has fully awakened and is now part of your hunter signature.'
                  : isAwakening
                    ? 'The pattern is visible now, but the system is still observing your behavior.'
                    : 'This identity remains locked. Its full awakening conditions stay hidden.'}
              </p>
            </div>
          </OrnateCard>

          <OrnateCard accent={isUnlocked ? color : '#6a7aaa'}>
            <div className={styles.section}>
              <div className={styles.sectionLabel} style={{ color: isUnlocked ? color : '#6a7aaa' }}>
                <span style={{ opacity: 0.5 }}>{'\u25A0'}</span> Signature effect
              </div>
              <p className={styles.effectText} style={{ color: isUnlocked ? color : 'var(--color-text-secondary)' }}>
                {isUnlocked ? skill.effect : 'Effect data remains sealed until this identity is unlocked.'}
              </p>
            </div>
          </OrnateCard>

          <p className={styles.footerNote}>
            Identity skills are earned through behavior, not XP, and their requirements are intentionally hidden.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
