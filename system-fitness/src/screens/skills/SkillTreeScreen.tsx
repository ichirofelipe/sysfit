import { useEffect, useMemo, useState } from 'react';
import { BottomNav, ScanLines } from '../../components';
import type { IdentitySkillProgress } from '../../domain/types';
import { computeIdentitySkillProgress } from '../../lib/formulas';
import { equipSkill, readProgression, unequipSkill } from '../../services/sessionPersistence';

type SkillTab = 'mechanical' | 'identity';
type NodeCategory = 'core' | 'str' | 'sta' | 'dis';

interface TemplateNode {
  id: string;
  x: number;
  y: number;
  r: number;
  label: string;
  sub: string;
  color: string;
  cat: NodeCategory;
  unlocked: boolean;
  prog: number;
  req: string | null;
}

interface IdentityMeta {
  icon: string;
  color: string;
  flavor: string;
}

const C = {
  bg0: '#020509',
  bg1: '#050e1a',
  bg2: '#091828',
  bg3: '#0d2038',
  b0: '#071828',
  b1: '#0d2a46',
  t0: '#d8f0ff',
  t1: '#7ec8e8',
  t2: '#2a6080',
  t3: '#0d3050',
  accent: '#00b8ff',
  accentDim: '#003d5a',
  green: '#00ff88',
  gold: '#ffc040',
  red: '#ff3a5c',
};

const IDENTITY_META: Record<string, IdentityMeta> = {
  stealth: { icon: '\u25CE', color: C.accent, flavor: '"Equipping Stealth does not make you stronger - it makes you invisible."' },
  analyst: { icon: '\u25C8', color: C.gold, flavor: '"The system reveals more to hunters who observe more."' },
  'iron-specialist': { icon: '\u2B21', color: C.red, flavor: '"Single-path devotion changes the shape of your output."' },
  'endurance-monk': { icon: '\u25B2', color: C.green, flavor: '"The system rewards the consistent before it rewards the strong."' },
  wanderer: { icon: '\u25C7', color: '#c8d0ff', flavor: '"Not every hunter evolves inside the same walls."' },
  phantom: { icon: '\u2736', color: '#b060ff', flavor: '"Some growth only happens when the system thinks no one is watching."' },
};

function hexPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index - Math.PI / 6;
    return `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`;
  }).join(' ');
}

function progressBetween(level: number, currentReq: number, nextReq?: number) {
  if (!nextReq) return 100;
  if (level >= nextReq) return 100;
  if (level <= currentReq) return 0;
  return Math.max(0, Math.min(100, Math.round(((level - currentReq) / (nextReq - currentReq)) * 100)));
}

function buildMechanicalNodes(level: number): TemplateNode[] {
  return [
    { id: 'core', x: 180, y: 44, r: 28, label: 'CORE', sub: 'System Core', color: C.accent, cat: 'core', unlocked: true, prog: 100, req: null },
    { id: 'iron-body', x: 96, y: 148, r: 22, label: 'Iron Body', sub: '+12% Str XP', color: C.accent, cat: 'str', unlocked: level >= 1, prog: level >= 5 ? 100 : progressBetween(level, 1, 5), req: null },
    { id: 'steel-body', x: 62, y: 255, r: 22, label: 'Steel Body', sub: '+18% Str XP', color: C.accent, cat: 'str', unlocked: level >= 5, prog: level >= 12 ? 100 : progressBetween(level, 5, 12), req: null },
    { id: 'titan-body', x: 40, y: 362, r: 22, label: 'Titan Body', sub: 'Mastery threshold', color: C.accentDim, cat: 'str', unlocked: level >= 12, prog: 0, req: 'Hunter Lv.12' },
    { id: 'endurance-core', x: 264, y: 148, r: 22, label: 'Endurance Core', sub: '+12% Sta XP', color: C.green, cat: 'sta', unlocked: level >= 1, prog: level >= 7 ? 100 : progressBetween(level, 1, 7), req: null },
    { id: 'second-wind', x: 298, y: 255, r: 22, label: '2nd Wind', sub: '+18% Sta XP', color: C.green, cat: 'sta', unlocked: level >= 7, prog: level >= 14 ? 100 : progressBetween(level, 7, 14), req: null },
    { id: 'iron-lungs', x: 320, y: 362, r: 22, label: 'Iron Lungs', sub: 'Tier III — hidden', color: C.green, cat: 'sta', unlocked: level >= 14, prog: 0, req: 'Hunter Lv.14' },
    { id: 'streak-guard', x: 180, y: 220, r: 20, label: 'Streak Guard', sub: 'Streak protection', color: C.gold, cat: 'dis', unlocked: level >= 10, prog: level >= 20 ? 100 : progressBetween(level, 10, 20), req: 'Hunter Lv.10' },
    { id: 'unbroken-will', x: 180, y: 318, r: 20, label: 'Unbroken Will', sub: '+15% Dis', color: C.gold, cat: 'dis', unlocked: level >= 20, prog: 0, req: 'Hunter Lv.20' },
    { id: 'system-devotion', x: 180, y: 416, r: 22, label: '???', sub: '???', color: C.gold, cat: 'dis', unlocked: false, prog: 0, req: 'Future branch' },
  ];
}

const EDGES = [
  { from: 'core', to: 'iron-body' },
  { from: 'iron-body', to: 'steel-body' },
  { from: 'steel-body', to: 'titan-body' },
  { from: 'core', to: 'endurance-core' },
  { from: 'endurance-core', to: 'second-wind' },
  { from: 'second-wind', to: 'iron-lungs' },
  { from: 'core', to: 'streak-guard' },
  { from: 'streak-guard', to: 'unbroken-will' },
  { from: 'unbroken-will', to: 'system-devotion' },
];

function ProgressArc({ node }: { node: TemplateNode }) {
  if (!node.unlocked || node.prog <= 0 || node.prog >= 100) return null;
  const r2 = node.r - 5;
  const startA = -Math.PI / 2;
  const endA = startA + (node.prog / 100) * Math.PI * 2;
  const x1 = (node.x + r2 * Math.cos(startA)).toFixed(2);
  const y1 = (node.y + r2 * Math.sin(startA)).toFixed(2);
  const x2 = (node.x + r2 * Math.cos(endA)).toFixed(2);
  const y2 = (node.y + r2 * Math.sin(endA)).toFixed(2);
  const large = node.prog > 50 ? 1 : 0;
  return <path d={`M${x1},${y1} A${r2},${r2} 0 ${large},1 ${x2},${y2}`} fill="none" stroke={node.color} strokeWidth="2.5" strokeOpacity="0.7" strokeLinecap="round" />;
}

function NodeIcon({ node }: { node: TemplateNode }) {
  if (!node.unlocked) {
    return (
      <g>
        <path d={`M${node.x - 4},${node.y} L${node.x - 4},${node.y + 5} L${node.x + 4},${node.y + 5} L${node.x + 4},${node.y} Z`} fill="none" stroke="#2a2258" strokeWidth="1.2" />
        <path d={`M${node.x - 3},${node.y} Q${node.x - 3},${node.y - 5} ${node.x},${node.y - 5} Q${node.x + 3},${node.y - 5} ${node.x + 3},${node.y}`} fill="none" stroke="#2a2258" strokeWidth="1.2" />
      </g>
    );
  }
  if (node.cat === 'core') return <text x={node.x} y={node.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill={node.color} fontFamily="var(--font-mono)" style={{ userSelect: 'none' }}>SF</text>;
  if (node.cat === 'str') return <path d={`M${node.x - 8},${node.y} L${node.x + 8},${node.y} M${node.x - 8},${node.y} L${node.x - 8},${node.y - 4} M${node.x + 8},${node.y} L${node.x + 8},${node.y - 4}`} stroke={node.color} strokeWidth="2.5" strokeLinecap="round" fill="none" />;
  if (node.cat === 'sta') return <path d={`M${node.x - 8},${node.y} Q${node.x - 4},${node.y - 7} ${node.x},${node.y} Q${node.x + 4},${node.y + 7} ${node.x + 8},${node.y}`} fill="none" stroke={node.color} strokeWidth="2" strokeLinecap="round" />;
  return <polygon points={`${node.x},${node.y - 8} ${node.x + 5},${node.y} ${node.x},${node.y + 8} ${node.x - 5},${node.y}`} fill="none" stroke={node.color} strokeWidth="1.5" />;
}

export function SkillTreeScreen() {
  const [tab, setTab] = useState<SkillTab>('mechanical');
  const [selectedNodeId, setSelectedNodeId] = useState('iron-body');
  const [progressionLevel, setProgressionLevel] = useState(1);
  const [equippedIds, setEquippedIds] = useState<string[]>([]);
  const [identitySkills, setIdentitySkills] = useState<IdentitySkillProgress[]>([]);

  useEffect(() => {
    const progression = readProgression();
    const builtNodes = buildMechanicalNodes(progression.level);
    const computedIdentitySkills = computeIdentitySkillProgress({
      totalSessions: progression.totalSessionsCompleted,
      sessionsByType: progression.sessionsByType,
      highSqsSessionCount: progression.highSqsSessionCount,
      hasInteractedWithClan: progression.hasInteractedWithClan,
      streakDays: progression.streakDays,
      rank: progression.rank,
      sessionLocations: progression.sessionLocations ?? [],
      nightSessionCount: progression.nightSessionCount ?? 0,
      justRightStreak: progression.justRightStreak ?? 0,
    });
    const unlockedIds = new Set([
      ...builtNodes.filter((node) => node.unlocked && node.prog === 100).map((node) => node.id),
      ...computedIdentitySkills.filter((skill) => skill.isUnlocked).map((skill) => skill.skillId),
    ]);
    const rawEquipped = progression.equippedSkillIds ?? [];
    const staleIds = rawEquipped.filter((id) => !unlockedIds.has(id));
    staleIds.forEach((id) => unequipSkill(id));
    const cleanEquipped = rawEquipped.filter((id) => unlockedIds.has(id));

    setProgressionLevel(progression.level);
    setEquippedIds(cleanEquipped);
    setIdentitySkills(computedIdentitySkills);
  }, []);

  const nodes = useMemo(() => buildMechanicalNodes(progressionLevel), [progressionLevel]);
  const nodeMap = useMemo(() => Object.fromEntries(nodes.map((node) => [node.id, node])) as Record<string, TemplateNode>, [nodes]);
  const selectedNode = nodeMap[selectedNodeId] ?? nodes[1];
  const selectedEquipped = equippedIds.includes(selectedNode.id);

  const unlockedMechanicalCount = nodes.filter((node) => node.cat !== 'core' && node.unlocked).length;
  const strengthCount = nodes.filter((node) => node.cat === 'str' && node.unlocked).length;
  const staminaCount = nodes.filter((node) => node.cat === 'sta' && node.unlocked).length;
  const disciplineCount = nodes.filter((node) => node.cat === 'dis' && node.unlocked).length;
  const unlockedIdentityCount = identitySkills.filter((skill) => skill.isUnlocked).length;

  function syncEquippedIds() {
    setEquippedIds(readProgression().equippedSkillIds ?? []);
  }

  function toggleEquip(id: string, isFullyUnlocked: boolean) {
    const current = new Set(readProgression().equippedSkillIds ?? []);
    if (current.has(id)) {
      unequipSkill(id);
    } else {
      equipSkill(id, isFullyUnlocked);
    }
    syncEquippedIds();
  }

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', paddingBottom: 'var(--bottom-nav-height)', position: 'relative', overflow: 'hidden', background: C.bg0 }}>
        <ScanLines />
        <style>{`
          @keyframes flowDash { from { stroke-dashoffset: 14; } to { stroke-dashoffset: 0; } }
          @keyframes glowBreath { 0%,100% { opacity:0.05; } 50% { opacity:0.16; } }
          @keyframes skillPulse { 0%,100% { opacity:0.3; } 50% { opacity:0.75; } }
        `}</style>

        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
          <div style={{ position: 'absolute', top: '5%', left: '-5%', width: 180, height: 260, borderRadius: '50%', background: `radial-gradient(circle,${C.accent}1a,transparent 70%)`, filter: 'blur(30px)' }} />
          <div style={{ position: 'absolute', top: '5%', right: '-5%', width: 180, height: 260, borderRadius: '50%', background: `radial-gradient(circle,${C.green}16,transparent 70%)`, filter: 'blur(28px)' }} />
          <div style={{ position: 'absolute', top: '42%', left: '25%', width: 140, height: 180, borderRadius: '50%', background: `radial-gradient(circle,${C.gold}12,transparent 70%)`, filter: 'blur(22px)' }} />
        </div>

        <div style={{ flexShrink: 0, position: 'relative', zIndex: 10 }}>
          <div style={{ padding: '10px 16px 6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
              <div style={{ fontSize: 9, color: C.accent, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.2em' }}>{'// Skill Tree'}</div>
              {tab === 'mechanical' && <div style={{ fontSize: 9, color: C.t3, fontFamily: 'var(--font-mono)' }}>{unlockedMechanicalCount} / 9 nodes</div>}
              {tab === 'identity' && <div style={{ fontSize: 9, color: C.t3, fontFamily: 'var(--font-mono)' }}>{unlockedIdentityCount} / {identitySkills.length} unlocked</div>}
            </div>

            {tab === 'mechanical' && (
              <div style={{ display: 'flex', gap: 14 }}>
                {[
                  ['Strength', C.accent, `${strengthCount} / 3`],
                  ['Stamina', C.green, `${staminaCount} / 3`],
                  ['Discipline', C.gold, `${disciplineCount} / 3`],
                ].map(([label, tone, value]) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <svg width="10" height="10" viewBox="0 0 10 10">
                      <polygon points="5,0.5 9.3,2.75 9.3,7.25 5,9.5 0.7,7.25 0.7,2.75" fill={`${tone}25`} stroke={tone} strokeWidth="1" />
                    </svg>
                    <span style={{ fontSize: 8, color: C.t3, fontFamily: 'var(--font-mono)' }}>{label}</span>
                    <span style={{ fontSize: 8, color: tone, fontFamily: 'var(--font-mono)' }}>{value}</span>
                  </div>
                ))}
              </div>
            )}
            {tab === 'identity' && <div style={{ fontSize: 9, color: C.t2, fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>Unlocked through behavior, not training.</div>}
          </div>

          <div style={{ display: 'flex', borderBottom: '0.5px solid rgba(255,255,255,0.06)' }}>
            {[
              ['mechanical', 'Mechanical', '\u2699'],
              ['identity', 'Identity', '\u25CE'],
            ].map(([id, label, icon]) => (
              <div
                key={id}
                onClick={() => setTab(id as SkillTab)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setTab(id as SkillTab);
                  }
                }}
                role="button"
                tabIndex={0}
                style={{
                  flex: 1,
                  padding: '7px 0',
                  textAlign: 'center',
                  cursor: 'pointer',
                  fontSize: 9,
                  fontWeight: tab === id ? 700 : 400,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: tab === id ? C.accent : C.t3,
                  fontFamily: 'var(--font-mono)',
                  borderBottom: `2px solid ${tab === id ? C.accent : 'transparent'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  transition: 'color 0.15s',
                }}
              >
                <span style={{ fontSize: 11 }}>{icon}</span>
                {label}
              </div>
            ))}
          </div>
        </div>

        {tab === 'identity' && (
          <div style={{ flex: 1, overflowY: 'auto', scrollbarWidth: 'none', padding: '12px 14px 80px', position: 'relative', zIndex: 5 }}>
            {identitySkills.map((skill) => {
              const meta = IDENTITY_META[skill.skillId] ?? { icon: '\u25CE', color: C.accent, flavor: '"An undisclosed identity signature."' };
              const isEquipped = equippedIds.includes(skill.skillId);
              const slotsFull = equippedIds.length >= 3 && !isEquipped;
              return (
                <div key={skill.skillId} style={{ marginBottom: 12, borderRadius: 8, overflow: 'hidden', border: `0.5px solid ${skill.isUnlocked ? `${meta.color}50` : '#181630'}`, borderLeft: `3px solid ${skill.isUnlocked ? meta.color : '#1e1c40'}`, background: C.bg2 }}>
                  <div style={{ padding: '12px 14px 10px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: `0.5px solid ${skill.isUnlocked ? `${meta.color}20` : 'rgba(255,255,255,0.04)'}` }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: skill.isUnlocked ? `${meta.color}18` : '#09081e', border: `0.5px solid ${skill.isUnlocked ? `${meta.color}50` : '#1e1c40'}`, fontSize: 16, color: skill.isUnlocked ? meta.color : '#2a2258' }}>
                      {meta.icon}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 3, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: skill.isUnlocked ? C.t0 : C.t2 }}>{skill.skillName}</div>
                        {skill.isUnlocked && !isEquipped && <div style={{ fontSize: 7, color: meta.color, border: `0.5px solid ${meta.color}50`, borderRadius: 3, padding: '1px 5px', fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>UNLOCKED</div>}
                        {isEquipped && <div style={{ fontSize: 7, color: C.green, border: `0.5px solid ${C.green}50`, borderRadius: 3, padding: '1px 5px', fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>EQUIPPED</div>}
                        {!skill.isUnlocked && <div style={{ fontSize: 7, color: C.t3, border: `0.5px solid ${C.b1}`, borderRadius: 3, padding: '1px 5px', fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>LOCKED</div>}
                      </div>
                      <div style={{ fontSize: 9, color: skill.isUnlocked ? meta.color : C.t3, fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>IDENTITY SKILL</div>
                    </div>
                  </div>
                  <div style={{ padding: '10px 14px', borderBottom: '0.5px solid rgba(255,255,255,0.04)' }}>
                    <div style={{ fontSize: 8, color: C.t3, fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 7 }}>Effect when equipped</div>
                    {[skill.isUnlocked ? skill.effect : 'Identity output remains sealed until the pattern fully stabilizes.'].map((effect) => (
                      <div key={effect} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, marginBottom: 5 }}>
                        <div style={{ width: 4, height: 4, borderRadius: '50%', background: skill.isUnlocked ? meta.color : '#2a2258', flexShrink: 0, marginTop: 4, opacity: skill.isUnlocked ? 0.8 : 0.4 }} />
                        <div style={{ fontSize: 10, color: skill.isUnlocked ? C.t1 : C.t3, lineHeight: 1.5, opacity: skill.isUnlocked ? 1 : 0.5 }}>{effect}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ padding: '10px 14px' }}>
                    <div style={{ fontSize: 8, color: skill.isUnlocked ? C.green : C.t3, fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 5 }}>{skill.isUnlocked ? 'Condition met' : 'Unlock condition'}</div>
                    <div style={{ fontSize: 10, color: C.t2, lineHeight: 1.5, marginBottom: 8 }}>{skill.unlockConditionLabel}</div>
                    <div style={{ height: 2, background: C.b0, borderRadius: 1, overflow: 'hidden', marginBottom: 4 }}>
                      <div style={{ width: `${skill.progressPercent}%`, height: '100%', background: skill.isUnlocked ? meta.color : C.t3, borderRadius: 1, opacity: skill.isUnlocked ? 1 : 0.5 }} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ fontSize: 8, color: skill.isUnlocked ? meta.color : C.t3, fontFamily: 'var(--font-mono)', fontStyle: 'italic', opacity: 0.75, maxWidth: '65%', lineHeight: 1.4 }}>{meta.flavor}</div>
                      {skill.isUnlocked && (
                        <div
                          onClick={slotsFull ? undefined : () => toggleEquip(skill.skillId, true)}
                          onKeyDown={(event) => {
                            if (!slotsFull && (event.key === 'Enter' || event.key === ' ')) {
                              event.preventDefault();
                              toggleEquip(skill.skillId, true);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          style={{
                            padding: '5px 12px',
                            fontSize: 8,
                            fontWeight: 700,
                            cursor: slotsFull ? 'default' : 'pointer',
                            fontFamily: 'var(--font-mono)',
                            letterSpacing: '0.12em',
                            textTransform: 'uppercase',
                            border: `0.5px solid ${slotsFull ? `${C.t3}30` : isEquipped ? `${C.t2}80` : `${meta.color}80`}`,
                            color: slotsFull ? C.t3 : isEquipped ? C.t2 : meta.color,
                            background: slotsFull ? 'transparent' : isEquipped ? 'transparent' : `${meta.color}15`,
                            clipPath: 'polygon(4px 0%,100% 0%,calc(100% - 4px) 100%,0% 100%)',
                            boxShadow: slotsFull || isEquipped ? '' : `0 0 10px ${meta.color}20`,
                            opacity: slotsFull ? 0.45 : 1,
                            flexShrink: 0,
                          }}
                        >
                          {slotsFull ? 'SLOTS FULL' : isEquipped ? 'UNEQUIP' : 'EQUIP'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'mechanical' && (
          <div style={{ flex: 1, position: 'relative', overflow: 'hidden', zIndex: 1 }}>
            <svg viewBox="0 0 360 460" style={{ width: '100%', height: '100%', position: 'absolute', inset: 0 }}>
              <defs>
                <filter id="sfGlow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="5" result="b" />
                  <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
                <filter id="sfGlowSm" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="2.5" result="b" />
                  <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
                <pattern id="sfLockHatch" patternUnits="userSpaceOnUse" width="8" height="8">
                  <path d="M0,8 L8,0" stroke="#1e1c40" strokeWidth="0.9" opacity="0.8" />
                  <path d="M-2,2 L2,-2" stroke="#1e1c40" strokeWidth="0.9" opacity="0.8" />
                  <path d="M6,10 L10,6" stroke="#1e1c40" strokeWidth="0.9" opacity="0.8" />
                </pattern>
              </defs>

              <text x="58" y="445" textAnchor="middle" fontSize="8" fill={C.accent} fillOpacity="0.12" fontFamily="var(--font-mono)" letterSpacing="3">STR</text>
              <text x="180" y="445" textAnchor="middle" fontSize="8" fill={C.gold} fillOpacity="0.12" fontFamily="var(--font-mono)" letterSpacing="3">DIS</text>
              <text x="302" y="445" textAnchor="middle" fontSize="8" fill={C.green} fillOpacity="0.12" fontFamily="var(--font-mono)" letterSpacing="3">STA</text>

              {EDGES.map((edge) => {
                const from = nodeMap[edge.from];
                const to = nodeMap[edge.to];
                if (!from || !to) return null;
                const lit = from.unlocked && to.unlocked;
                const stroke = lit ? from.color : from.unlocked ? from.color : '#0e0d1e';
                return (
                  <g key={`edge-${edge.from}-${edge.to}`}>
                    {lit && <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={stroke} strokeWidth="8" strokeOpacity="0.07" filter="url(#sfGlow)" />}
                    <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={stroke} strokeWidth={lit ? 1.5 : 1} strokeOpacity={lit ? 0.35 : from.unlocked ? 0.2 : 0.12} strokeDasharray={!lit ? '5 4' : undefined} />
                    {lit && <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={stroke} strokeWidth="2" strokeOpacity="0.55" strokeDasharray="8 6" style={{ animation: 'flowDash 1.2s linear infinite' }} />}
                  </g>
                );
              })}

              {nodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                const isEquipped = equippedIds.includes(node.id);
                const borderColor = node.unlocked ? node.color : '#181630';
                return (
                  <g key={node.id} onClick={() => setSelectedNodeId(node.id)} style={{ cursor: 'pointer' }}>
                    {node.unlocked && <polygon points={hexPoints(node.x, node.y, node.r + 12)} fill={node.color} filter="url(#sfGlow)" style={{ animation: 'glowBreath 3s ease-in-out infinite' }} />}
                    {isSelected && <polygon points={hexPoints(node.x, node.y, node.r + 7)} fill="none" stroke={node.unlocked ? node.color : C.t3} strokeWidth="1" strokeOpacity="0.5" style={{ animation: 'skillPulse 1.8s ease-in-out infinite' }} />}
                    <polygon points={hexPoints(node.x, node.y, node.r + 3)} fill="none" stroke={borderColor} strokeWidth="0.5" strokeOpacity="0.25" />
                    <polygon points={hexPoints(node.x, node.y, node.r)} fill={node.unlocked ? `${node.color}1a` : 'url(#sfLockHatch)'} stroke={borderColor} strokeWidth={isSelected ? 2 : 1.5} filter={isSelected && node.unlocked ? 'url(#sfGlowSm)' : undefined} />
                    <polygon points={hexPoints(node.x, node.y, node.r - 7)} fill="none" stroke={node.unlocked ? `${node.color}35` : '#0e0d1e'} strokeWidth="0.5" />
                    <ProgressArc node={node} />
                    <NodeIcon node={node} />
                    {isEquipped && node.cat !== 'core' && (
                      <g filter="url(#sfGlowSm)">
                        <circle cx={node.x + node.r - 1} cy={node.y - node.r + 3} r="5" fill={C.green} stroke="#06050f" strokeWidth="1.2" />
                        <path d={`M${node.x + node.r - 3.5},${node.y - node.r + 3} L${node.x + node.r - 1.5},${node.y - node.r + 5} L${node.x + node.r + 2},${node.y - node.r + 1}`} stroke="#fff" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                      </g>
                    )}
                    {node.cat !== 'core' && <text x={node.x} y={node.y + node.r + 11} textAnchor="middle" fontSize="7" fill={node.unlocked ? node.color : '#2a2258'} fontFamily="var(--font-mono)" fillOpacity={node.unlocked ? 0.75 : 0.35} style={{ userSelect: 'none' }}>{node.label}</text>}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {tab === 'mechanical' && (
          <div style={{ flexShrink: 0, borderTop: `0.5px solid ${selectedNode.unlocked ? `${selectedNode.color}40` : '#0e0d1e'}`, background: `linear-gradient(0deg,#06050f 60%,${selectedNode.unlocked ? `${selectedNode.color}0a` : 'transparent'})`, padding: '10px 14px 12px', position: 'relative', zIndex: 10 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <svg width="38" height="38" viewBox="0 0 38 38" style={{ flexShrink: 0 }}>
                <polygon points={hexPoints(19, 19, 17)} fill={selectedNode.unlocked ? `${selectedNode.color}20` : '#09081a'} stroke={selectedNode.unlocked ? selectedNode.color : '#181630'} strokeWidth="1.5" />
                <polygon points={hexPoints(19, 19, 11)} fill="none" stroke={selectedNode.unlocked ? `${selectedNode.color}40` : '#0e0d1e'} strokeWidth="0.5" />
              </svg>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: selectedNode.unlocked ? C.t0 : C.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{selectedNode.label}</div>
                  {selectedEquipped && selectedNode.cat !== 'core' && <div style={{ fontSize: 7, color: C.green, fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', border: `0.5px solid ${C.green}60`, borderRadius: 3, padding: '1px 4px', flexShrink: 0 }}>EQUIPPED</div>}
                  {!selectedNode.unlocked && <div style={{ fontSize: 7, color: C.red, fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', border: `0.5px solid ${C.red}60`, borderRadius: 3, padding: '1px 4px', flexShrink: 0 }}>LOCKED</div>}
                </div>
                <div style={{ fontSize: 10, color: selectedNode.unlocked ? selectedNode.color : C.t3, marginBottom: selectedNode.req || selectedNode.prog > 0 ? 4 : 0 }}>{selectedNode.sub}</div>
                {selectedNode.req && !selectedNode.unlocked && <div style={{ fontSize: 8, color: `${C.red}cc`, fontFamily: 'var(--font-mono)' }}>Requires: {selectedNode.req}</div>}
                {selectedNode.unlocked && selectedNode.prog > 0 && selectedNode.prog < 100 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <div style={{ flex: 1, height: 2, background: C.b0, borderRadius: 1, overflow: 'hidden' }}>
                      <div style={{ width: `${selectedNode.prog}%`, height: '100%', background: selectedNode.color, borderRadius: 1 }} />
                    </div>
                    <span style={{ fontSize: 8, color: C.t3, fontFamily: 'var(--font-mono)', flexShrink: 0 }}>{selectedNode.prog}%</span>
                  </div>
                )}
                {selectedNode.prog === 100 && selectedNode.unlocked && !selectedEquipped && selectedNode.cat !== 'core' && <div style={{ fontSize: 8, color: selectedNode.color, fontFamily: 'var(--font-mono)', marginTop: 2 }}>&#10003; MASTERED</div>}
              </div>
            </div>

            {!selectedNode.unlocked && <div style={{ marginTop: 8, padding: '7px 0', textAlign: 'center', border: `0.5px solid ${C.t3}30`, color: C.t3, fontSize: 9, fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', clipPath: 'polygon(6px 0%,100% 0%,calc(100% - 6px) 100%,0% 100%)', opacity: 0.55 }}>LOCKED - REQUIRES {selectedNode.req}</div>}

            {selectedNode.unlocked && selectedNode.prog === 100 && selectedNode.cat !== 'core' && (() => {
              const slotsFull = equippedIds.length >= 3 && !selectedEquipped;
              return (
                <div
                  onClick={slotsFull ? undefined : () => toggleEquip(selectedNode.id, true)}
                  onKeyDown={(event) => {
                    if (!slotsFull && (event.key === 'Enter' || event.key === ' ')) {
                      event.preventDefault();
                      toggleEquip(selectedNode.id, true);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  style={{
                    marginTop: 8,
                    padding: '7px 0',
                    textAlign: 'center',
                    cursor: slotsFull ? 'default' : 'pointer',
                    border: `0.5px solid ${slotsFull ? `${C.t3}30` : selectedEquipped ? `${C.t2}80` : `${selectedNode.color}80`}`,
                    color: slotsFull ? C.t3 : selectedEquipped ? C.t2 : selectedNode.color,
                    fontSize: 10,
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.14em',
                    clipPath: 'polygon(6px 0%,100% 0%,calc(100% - 6px) 100%,0% 100%)',
                    background: slotsFull ? 'transparent' : selectedEquipped ? 'transparent' : `${selectedNode.color}15`,
                    opacity: slotsFull ? 0.45 : 1,
                  }}
                >
                  {slotsFull ? 'SLOTS FULL - UNEQUIP ANOTHER' : selectedEquipped ? 'UNEQUIP' : 'EQUIP SKILL'}
                </div>
              );
            })()}
          </div>
        )}
      </div>
      <BottomNav accentColor={C.accent} />
    </>
  );
}
