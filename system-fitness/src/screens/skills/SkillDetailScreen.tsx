import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell, CornerBrackets, ScanLines, SkillBadge, OrnateCard } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { equipSkill, readProgression, unequipSkill } from '../../services/sessionPersistence';
import styles from './SkillDetailScreen.module.css';

interface SkillData {
  name: string;
  path: string;
  tier: string;
  pathColor: string;
  desc: string;
  effect: string;
  status: string;
  earnedBy: string;
  rankReq: string;
  progressPct: number;
  progressSessions: number;
  progressNeeded: number;
  nextTier: string;
  equipped: boolean;
}

const SKILL_DB: Record<string, SkillData> = {
  'iron-body': {
    name: 'Iron Body',
    path: 'Strength path',
    tier: 'Tier I',
    pathColor: '#00b8ff',
    desc: 'Foundation of physical resilience. Increases base strength conditioning and reduces injury risk during heavy training.',
    effect: '+8 Strength per session',
    status: 'Equipped',
    earnedBy: 'Complete 5 strength missions',
    rankReq: 'Rank E',
    progressPct: 84,
    progressSessions: 84,
    progressNeeded: 100,
    nextTier: 'Steel Body',
    equipped: true,
  },
  'quick-step': {
    name: 'Quick Step',
    path: 'Speed path',
    tier: 'Tier I',
    pathColor: '#ffc040',
    desc: 'Enhances reaction speed and footwork agility. Boosts speed stat during sprint-type missions.',
    effect: '+6 Speed per session',
    status: 'Available',
    earnedBy: 'Complete 5 speed missions',
    rankReq: 'Rank E',
    progressPct: 45,
    progressSessions: 45,
    progressNeeded: 100,
    nextTier: 'Velocity Boost',
    equipped: false,
  },
  'endurance-core': {
    name: 'Endurance Core',
    path: 'Stamina path',
    tier: 'Tier I',
    pathColor: '#00ff88',
    desc: 'Builds aerobic base and fatigue resistance. Reduces stamina drain during long sessions.',
    effect: 'Fatigue recovery +10%',
    status: 'Available',
    earnedBy: 'Complete 5 stamina missions',
    rankReq: 'Rank E',
    progressPct: 30,
    progressSessions: 30,
    progressNeeded: 100,
    nextTier: 'Second Wind',
    equipped: false,
  },
};

const FALLBACK: SkillData = {
  name: 'Unknown Skill',
  path: 'Unknown path',
  tier: 'Tier I',
  pathColor: '#00b8ff',
  desc: 'Skill data not found.',
  effect: '-',
  status: '-',
  earnedBy: '-',
  rankReq: '-',
  progressPct: 0,
  progressSessions: 0,
  progressNeeded: 100,
  nextTier: '-',
  equipped: false,
};

export function SkillDetailScreen() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const skill = (id && SKILL_DB[id]) ? SKILL_DB[id] : FALLBACK;
  const c = skill.pathColor;
  const theme = getRankTheme(readProgression().rank);
  const [isEquipped, setIsEquipped] = useState<boolean>(
    () => (readProgression().equippedSkillIds ?? []).includes(id ?? '')
  );
  const [slotsFull, setSlotsFull] = useState<boolean>(
    () => (readProgression().equippedSkillIds ?? []).length >= 3
  );
  const statusLabel = isEquipped ? 'Equipped' : skill.status;

  return (
    <AppShell>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets color={c} />
        <div className={styles.topBar}>
          <button className={styles.back} onClick={() => navigate(-1)}>{'<-'} Back</button>
          <span className={styles.sysTag} style={{ color: c }}>// SKILL DETAIL</span>
        </div>

        <OrnateCard accent={c} className={styles.heroCard}>
          <div className={styles.heroCard} style={{ borderTopColor: 'transparent', marginBottom: 0, padding: 0, background: 'transparent', border: 'none' }}>
            <SkillBadge skillId={id ?? ''} color={c} size="md" equipped={isEquipped} />
            <div className={styles.heroInfo}>
              <p className={styles.pathLabel} style={{ color: c }}>{skill.path} - {skill.tier}</p>
              <h1 className={styles.skillName}>{skill.name}</h1>
            </div>
          </div>
        </OrnateCard>
        <p className={styles.skillDesc}>{skill.desc}</p>

        <div className={styles.statsGrid}>
          {[
            { k: 'Effect', v: skill.effect },
            { k: 'Status', v: statusLabel, color: isEquipped ? '#00ff88' : undefined },
            { k: 'Earned by', v: skill.earnedBy },
            { k: 'Rank req.', v: skill.rankReq },
          ].map(s => (
            <div
              key={s.k}
              className={styles.statBox}
              style={{ background: `${c}10`, border: `0.5px solid ${c}35` }}
            >
              <p className={styles.statKey}>{s.k}</p>
              <p className={styles.statVal} style={{ color: s.color }}>{s.v}</p>
            </div>
          ))}
        </div>

        <div className={styles.section}>
          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color: c, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> Evolution path
          </div>
          <div className={styles.evoTrack}>
            <div className={styles.evoNode} style={{ borderColor: c, color: c }}>I</div>
            <div className={styles.evoLine} style={{ background: `${c}40` }} />
            <div className={styles.evoNode} style={{ borderColor: '#0d2a46', color: '#0d2a46' }}>II</div>
            <div className={styles.evoLine} style={{ background: '#0d2a46' }} />
            <div className={styles.evoNode} style={{ borderColor: '#0d2a46', color: '#0d2a46' }}>III</div>
          </div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill}
              style={{ width: `${skill.progressPct}%`, background: c }} />
          </div>
          <p className={styles.progressNote}>
            {skill.progressSessions} / {skill.progressNeeded} sessions -{' '}
            {skill.progressNeeded - skill.progressSessions} more to unlock {skill.nextTier}
          </p>
        </div>

        <div className={styles.section}>
          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color: theme.c, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> How to progress
          </div>
          <OrnateCard accent={theme.c}>
            <div className={styles.infoCard} style={{ background: 'transparent', border: 'none', padding: 0 }}>
              <p className={styles.infoText}>
                Continue completing {skill.path.replace(' path', '').toLowerCase()} missions.
                Each completed session advances this skill. Maintain daily consistency for
                bonus progression multiplier.
              </p>
            </div>
          </OrnateCard>
        </div>

        {/* Action buttons */}
        <div className={styles.actions}>
          {(() => {
            const isFullyUnlocked = skill.progressPct >= 100;
            const cannotEquip = !isEquipped && (slotsFull || !isFullyUnlocked);
            return (
              <button
                className={styles.equipBtn}
                style={{ background: isEquipped ? '#0d2a46' : cannotEquip ? '#0d2a4680' : c, border: isEquipped ? `1px solid ${c}` : 'none' }}
                onClick={() => {
                  if (!id) return;
                  if (isEquipped) {
                    unequipSkill(id);
                    setIsEquipped(false);
                    setSlotsFull((readProgression().equippedSkillIds ?? []).length >= 3);
                  } else {
                    if (cannotEquip) return;
                    equipSkill(id, isFullyUnlocked);
                    setIsEquipped(true);
                    setSlotsFull((readProgression().equippedSkillIds ?? []).length >= 3);
                  }
                }}
                disabled={cannotEquip}
              >
                <span className={styles.equipBtnShimmer} />
                {isEquipped ? 'Unequip skill' : slotsFull ? 'Slots full (3/3)' : !isFullyUnlocked ? 'In Progress' : 'Equip skill'}
              </button>
            );
          })()}
          <button className={styles.treeBtn} onClick={() => navigate('/skill-tree')}>
            View skill tree
          </button>
        </div>
      </div>
    </AppShell>
  );
}
