import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ExercisePostureCard, FocusBadge, OrnateCard } from '../../components';
import type {
  EquipmentInventory,
  EquipmentItemId,
  MissionDetail,
  SessionBlock,
  SessionTemplate,
} from '../../domain/types';

const MAIN_BLOCK_LABELS = ['Primary', 'Secondary', 'Accessory', 'Finisher', 'Auxiliary', 'Supplemental'];

function getBlockLabel(blocks: SessionBlock[], index: number): string {
  const b = blocks[index];
  if (!b) return `Block ${index + 1}`;
  if (b.phase === 'warm-up') return 'Warm-up';
  if (b.phase === 'cool-down') return 'Cool-down';
  const mainIndex = blocks.slice(0, index + 1).filter((e) => e.phase !== 'warm-up' && e.phase !== 'cool-down').length - 1;
  return MAIN_BLOCK_LABELS[mainIndex] ?? `Block ${index + 1}`;
}
import {
  EQUIPMENT_CATALOG,
  EQUIPMENT_ORDER,
  EQUIPMENT_RARITY_COLORS,
  buildDefaultMissionInventory,
  getEquipmentIdsForArchetype,
  normalizeMissionLoadoutItemIds,
} from '../../lib/equipmentCatalog';
import { TIER_LABELS } from '../../lib/formulas';
import { lookupExerciseMedia, lookupExercisePosePreviewAsset } from '../../lib/exerciseMedia';
import { getRankTheme } from '../../lib/rankColors';
import { buildFocusTarget, deriveGoalFromArchetype, getArchetypeConfig, getBalancedFocusOption, resolveInitialFocusTarget, type SubFocusOption } from '../../lib/sessionFocus';
import { services } from '../../services';
import {
  computeTrainingDebt,
  computeSleepModifier as sleepMod,
  persistPreferredMissionLoadout,
  readAdaptationProfile,
  readFatigue,
  readLastSleep,
  readProgression,
} from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import { useSessionStore } from '../../stores/useSessionStore';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './MissionDetailScreen.module.css';

const RANK_ORDER: Record<string, number> = {
  E: 0,
  D: 1,
  C: 2,
  B: 3,
  A: 4,
  S: 5,
  SS: 6,
  SSS: 7,
  Monarch: 8,
};

const TYPE_COLOR: Record<string, string> = {
  daily: '#00ff88',
  weekly: '#00b8ff',
};

const TYPE_LABEL: Record<string, string> = {
  daily: 'Daily · Side quest',
  weekly: 'Weekly · Main quest',
};

const WORKOUT_STAT_FOCUS: Record<string, { label: string; stats: string[]; color: string }> = {
  'upper-body': { label: 'Strength', stats: ['STR', 'SPD'], color: '#00b8ff' },
  'lower-body': { label: 'Strength + Speed', stats: ['STR', 'SPD'], color: '#00ff88' },
  'full-body': { label: 'Strength + Stamina', stats: ['STR', 'STA'], color: '#3a9aff' },
  'core-stability': { label: 'Recovery + Discipline', stats: ['REC', 'DIS'], color: '#ffc040' },
  'cardio-endurance': { label: 'Stamina + Speed', stats: ['STA', 'SPD'], color: '#ff3a5c' },
  'mobility-recovery': { label: 'Recovery', stats: ['REC', 'DIS'], color: '#7ec8e8' },
};

function buildMissionInventory(loadoutItemIds: EquipmentItemId[]): EquipmentInventory {
  const progression = readProgression();
  const baseInventory = buildDefaultMissionInventory(progression.ownedEquipmentItemIds);
  return {
    ownedEquipmentItemIds: baseInventory.ownedEquipmentItemIds,
    preferredMissionLoadoutItemIds: normalizeMissionLoadoutItemIds(
      baseInventory.ownedEquipmentItemIds,
      loadoutItemIds,
    ),
  };
}

export function MissionDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const userId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const restrictions = useOnboardingStore((s) => s.restrictions);
  const rememberedFocusByArchetype = useSessionStore((s) => s.rememberedFocusByArchetype);

  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [resolvedTemplate, setResolvedTemplate] = useState<SessionTemplate | null>(null);
  const [prescriptionReasoning, setPrescriptionReasoning] = useState<string | null>(null);
  const [loadoutOpen, setLoadoutOpen] = useState(false);
  const [bodyFocusOpen, setBodyFocusOpen] = useState(false);
  const [pendingLaunchLoadout, setPendingLaunchLoadout] = useState<EquipmentItemId[]>([]);
  const [selectedBodyFocus, setSelectedBodyFocus] = useState<SubFocusOption | null>(null);

  const progression = readProgression();
  const defaultInventory = useMemo(
    () => buildDefaultMissionInventory(progression.ownedEquipmentItemIds),
    [progression.ownedEquipmentItemIds],
  );
  const [selectedLoadout, setSelectedLoadout] = useState<EquipmentItemId[]>(
    () => defaultInventory.preferredMissionLoadoutItemIds.slice(0, 2),
  );

  const normalizedSelectedLoadout = normalizeMissionLoadoutItemIds(
    defaultInventory.ownedEquipmentItemIds,
    selectedLoadout,
  );

  function resolveMissionGoal(detail: MissionDetail) {
    if (detail.workoutType) return deriveGoalFromArchetype(detail.workoutType);
    return detail.statTargets.strength ? 'strength' : 'general';
  }

  function resolvePreviewFocusTarget(detail: MissionDetail) {
    if (!detail.workoutType) return null;
    return resolveInitialFocusTarget(
      detail.workoutType,
      progression.rank,
      rememberedFocusByArchetype[detail.workoutType] ?? null,
    );
  }

  const fatigue = readFatigue();
  const adaptationProfile = readAdaptationProfile();
  const trainingDebt = computeTrainingDebt(progression.lastSessionDate, progression.streakDays);
  const lastSleep = readLastSleep();
  const sleepModifier = sleepMod(lastSleep);
  const fatigueState = fatigue.value <= 25
    ? 'Fresh'
    : fatigue.value <= 50
      ? 'Active'
      : fatigue.value <= 75
        ? 'Strained'
        : 'Overloaded';
  const fatigueColor = {
    Fresh: '#00ff88',
    Active: '#ffc040',
    Strained: '#ff7a20',
    Overloaded: '#ff3a5c',
  }[fatigueState]!;

  const tuningReasons: string[] = [];
  if (fatigueState === 'Strained') tuningReasons.push('Fatigue - volume reduced to avoid overtraining');
  if (fatigueState === 'Overloaded') tuningReasons.push('Overloaded - intensity significantly reduced');
  if (fatigueState === 'Fresh') tuningReasons.push('Fresh - full volume and intensity available');
  if (sleepModifier < 0.8) tuningReasons.push('Low sleep logged - recovery rate reduced');
  if (sleepModifier >= 1.2) tuningReasons.push('Optimal sleep logged - recovery accelerated');
  if (trainingDebt.isInDebt) tuningReasons.push(`Training debt - ${trainingDebt.emptyDays} day gap detected`);
  if (adaptationProfile.nextSessionTuning.repMultiplier > 1.0) tuningReasons.push('Progressive load - volume increased from recent easy feedback');
  if (adaptationProfile.nextSessionTuning.repMultiplier < 1.0) tuningReasons.push('Adaptive reduction - volume scaled back from difficulty feedback');
  if (tuningReasons.length === 0) tuningReasons.push('Baseline - no modifiers active');

  useEffect(() => {
    if (!id) return;
    const missionId = id;
    let cancelled = false;

    async function loadMission() {
      setLoading(true);
      try {
        const nextMission = await services.missions.getMissionDetail(missionId);
        if (cancelled) return;
        setMission(nextMission);

        const goal = resolveMissionGoal(nextMission);
        const focusTarget = resolvePreviewFocusTarget(nextMission);
        const inventory = buildMissionInventory(normalizedSelectedLoadout);
        const score = await services.prescription.computeLiveScore(
          userId,
          goal,
          inventory,
          restrictions,
        );
        const rx = await services.prescription.prescribeSession(
          score,
          goal,
          inventory,
          restrictions,
          focusTarget,
        );
        if (cancelled) return;
        const template = (nextMission.workoutType
          ? [rx.primary, ...rx.alternatives].find((entry) => entry.workoutType === nextMission.workoutType)
          : undefined) ?? rx.primary;
        setResolvedTemplate(template);
        setPrescriptionReasoning(rx.reasoning ?? null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadMission();
    return () => {
      cancelled = true;
    };
  }, [id, normalizedSelectedLoadout.join('|'), progression.rank, rememberedFocusByArchetype, restrictions, userId]);

  function toggleLoadoutItem(itemId: EquipmentItemId) {
    setSelectedLoadout((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((entry) => entry !== itemId);
      }
      if (prev.length >= 2) {
        // FIFO: drop oldest selection, append new
        return [...prev.slice(1), itemId];
      }
      return [...prev, itemId];
    });
  }

  async function handleLaunch(loadoutItemIds: EquipmentItemId[]) {
    if (!mission) return;
    setStarting(true);
    const effectiveLoadout = loadoutItemIds.length > 0 ? loadoutItemIds : (['bodyweight'] as EquipmentItemId[]);
    const inventory = buildMissionInventory(effectiveLoadout);
    persistPreferredMissionLoadout(effectiveLoadout);

    try {
      const goal = resolveMissionGoal(mission);
      const focusTarget = resolvePreviewFocusTarget(mission);
      const playerRank = readProgression().rank;

      if (RANK_ORDER[playerRank] >= RANK_ORDER.C) {
        if (!mission.workoutType) {
          navigate('/session/focus', {
            state: { missionId: mission.id, archetype: 'full-body', goal, loadoutItemIds: effectiveLoadout },
          });
          return;
        }
        if (mission.workoutType === 'full-body') {
          setPendingLaunchLoadout(effectiveLoadout);
          setSelectedBodyFocus(null);
          setBodyFocusOpen(true);
          setStarting(false);
          return;
        }
        // Specific typed mission: prescribe directly with the mission's archetype
        const score = await services.prescription.computeLiveScore(userId, goal, inventory, restrictions);
        const rx = await services.prescription.prescribeSession(score, goal, inventory, restrictions, focusTarget);
        const template = [rx.primary, ...rx.alternatives].find((t) => t.workoutType === mission.workoutType) ?? rx.primary;
        navigate(`/session/${mission.id}`, { state: { template } });
        return;
      }

      const score = await services.prescription.computeLiveScore(userId, goal, inventory, restrictions);
      const rx = await services.prescription.prescribeSession(score, goal, inventory, restrictions, focusTarget);
      const template = (mission.workoutType
        ? [rx.primary, ...rx.alternatives].find((entry) => entry.workoutType === mission.workoutType)
        : undefined) ?? rx.primary;
      navigate(`/session/${mission.id}`, { state: { template } });
    } catch {
      setStarting(false);
    }
  }

  async function handleBodyFocusConfirm() {
    if (!mission) return;
    setBodyFocusOpen(false);
    setStarting(true);
    const focusOption = selectedBodyFocus ?? getBalancedFocusOption('full-body');
    const focusTarget = buildFocusTarget('full-body', focusOption.id);
    const inventory = buildMissionInventory(pendingLaunchLoadout);
    const goal = resolveMissionGoal(mission);
    try {
      const score = await services.prescription.computeLiveScore(userId, goal, inventory, restrictions);
      const rx = await services.prescription.prescribeSession(score, goal, inventory, restrictions, focusTarget);
      const template = [rx.primary, ...rx.alternatives].find((t) => t.workoutType === 'full-body') ?? rx.primary;
      navigate(`/session/${mission.id}`, { state: { template } });
    } catch {
      setStarting(false);
    }
  }

  if (loading || !mission) {
    return (
      <div className={styles.screen}>
        <div className={styles.loading}>Loading mission...</div>
      </div>
    );
  }

  const color = TYPE_COLOR[mission.type] ?? '#00b8ff';
  const themeColor = getRankTheme(progression.rank).c;
  const pct = Math.round(mission.progress * 100);
  const sessionsDone = Math.floor(mission.progress * (mission.requirements.length || 1));
  const sessionLog = mission.requirements.map((req, i) => ({
    label: req,
    done: i < sessionsDone,
  }));
  const rewardParts = mission.rewardPreview.split(',').map((value) => value.trim());

  return (
    <>
      <div className={styles.screen}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>← Back</button>
        <p className={styles.sysTag}>// Mission detail</p>

        <div className={styles.headerCard} style={{ borderLeftColor: color }}>
          <p className={styles.typeLabel} style={{ color }}>{TYPE_LABEL[mission.type] ?? mission.type}</p>
          <h1 className={styles.title}>{mission.title}</h1>
          <p className={styles.desc}>{mission.description}</p>
        </div>

        <div className={styles.statsGrid}>
          <div className={styles.statBox}>
            <p className={styles.statVal} style={{ color: '#7ec8e8' }}>{sessionsDone}</p>
            <p className={styles.statKey}>Sessions done</p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statVal} style={{ color: pct >= 100 ? '#00ff88' : 'var(--color-text-secondary)' }}>
              {Math.max(0, mission.requirements.length - sessionsDone)}
            </p>
            <p className={styles.statKey}>Remaining</p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statVal} style={{ color: '#7ec8e8' }}>4</p>
            <p className={styles.statKey}>Days left</p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statVal} style={{ color: '#7ec8e8' }}>{pct}%</p>
            <p className={styles.statKey}>Complete</p>
          </div>
        </div>

        {sessionLog.length > 0 && (
          <div className={styles.section}>
            <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ opacity: 0.5 }}>■</span> Session progress
            </div>
            {sessionLog.map((row, i) => (
              <div
                key={i}
                className={styles.logRow}
                style={{ borderBottomColor: i < sessionLog.length - 1 ? '#0f0e1e' : 'transparent' }}
              >
                <span className={styles.logLeft}>{row.label}</span>
                <span className={styles.logRight} style={{ color: row.done ? '#00ff88' : 'var(--color-text-muted)' }}>
                  {row.done ? '✓' : '—'}
                </span>
              </div>
            ))}
          </div>
        )}

        {(() => {
          const wt = mission.workoutType;
          const focus = wt ? WORKOUT_STAT_FOCUS[wt] : null;
          if (!wt || !focus) return null;
          return (
            <div className={styles.section}>
              <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color: focus.color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <span style={{ opacity: 0.5 }}>■</span> Stat development target
              </div>
              <div style={{
                background: '#070613',
                border: `0.5px solid ${focus.color}30`,
                borderRadius: 4,
                padding: '10px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}>
                <div>
                  <p style={{ fontSize: 13, color: focus.color, marginBottom: 2 }}>
                    {focus.label}
                  </p>
                  <p style={{ fontSize: 10, color: 'var(--color-text-secondary)' }}>
                    This session builds: {focus.stats.join(' · ')}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {focus.stats.map((stat) => (
                    <span key={stat} style={{
                      fontSize: 10,
                      fontFamily: 'var(--font-mono)',
                      letterSpacing: '0.06em',
                      padding: '3px 7px',
                      borderRadius: 3,
                      background: `${focus.color}15`,
                      border: `0.5px solid ${focus.color}40`,
                      color: focus.color,
                    }}>
                      {stat}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

        <div className={styles.section}>
          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color: fatigueColor, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> System readiness
          </div>
          <OrnateCard accent={fatigueColor}>
            <div style={{
              background: 'transparent',
              border: 'none',
              borderRadius: 4,
              padding: 0,
            }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <p style={{ fontSize: 10, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>FATIGUE STATE</p>
                <p style={{ fontSize: 13, color: fatigueColor, marginTop: 2 }}>{fatigueState}</p>
              </div>
              <span style={{
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
                padding: '3px 8px',
                borderRadius: 3,
                background: `${fatigueColor}10`,
                border: `0.5px solid ${fatigueColor}30`,
                color: fatigueColor,
              }}>
                {fatigue.value}/100
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, paddingTop: 8, borderTop: '0.5px solid #0f0e1e' }}>
              <div>
                <p style={{ fontSize: 10, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>STREAK</p>
                <p style={{ fontSize: 12, color: progression.streakDays > 0 ? '#ffc040' : 'var(--color-text-secondary)', marginTop: 2 }}>
                  {progression.streakDays > 0 ? `${progression.streakDays} day${progression.streakDays > 1 ? 's' : ''}` : 'No streak'}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ fontSize: 10, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>SLEEP MOD</p>
                <p style={{ fontSize: 12, color: sleepModifier >= 1.2 ? '#00ff88' : sleepModifier < 0.8 ? '#ff7a20' : 'var(--color-text-secondary)', marginTop: 2 }}>
                  {sleepModifier >= 1.2
                    ? `${sleepModifier}× optimal`
                    : sleepModifier < 0.8
                      ? `${sleepModifier}× reduced`
                      : lastSleep
                        ? `${sleepModifier}× normal`
                        : 'No data'}
                </p>
              </div>
            </div>
            <div style={{ paddingTop: 8, borderTop: '0.5px solid #0f0e1e' }}>
              <p style={{ fontSize: 10, color: '#00b8ff', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 6 }}>
                SESSION TUNING
              </p>
              {tuningReasons.map((reason, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 4 }}>
                  <span style={{ fontSize: 7, color: '#00b8ff', marginTop: 4, flexShrink: 0 }}>◆</span>
                  <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{reason}</p>
                </div>
              ))}
            </div>
            {adaptationProfile.nextSessionTuning.intensityNote ? (
              <div style={{ paddingTop: 8, borderTop: '0.5px solid #0f0e1e' }}>
                <p style={{ fontSize: 10, color: '#00b8ff', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 4 }}>
                  SYSTEM ADAPTATION
                </p>
                <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                  {adaptationProfile.nextSessionTuning.intensityNote}
                </p>
              </div>
            ) : null}
            </div>
          </OrnateCard>
        </div>

        <div className={styles.section}>
          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> Rewards on completion
          </div>
          <div className={styles.rewardRow}>
            {rewardParts.map((part, i) => (
              <span
                key={i}
                className={styles.rewardPill}
                style={i === 0
                  ? { background: '#091828', border: '0.5px solid #1a4060', color: '#7ec8e8' }
                  : { background: '#050f0a', border: '0.5px solid #0a2015', color: '#00ff88' }}
              >
                {part}
              </span>
            ))}
          </div>
        </div>

        {resolvedTemplate && (
          <div className={styles.section}>
            <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color: themeColor, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ opacity: 0.5 }}>■</span> Prescribed session
            </div>
            <OrnateCard accent={themeColor}>
              <div style={{
                background: 'transparent',
                border: 'none',
                borderRadius: 4,
                padding: 0,
                marginBottom: 8,
              }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <p style={{ fontSize: 13, color: '#7ec8e8', marginBottom: 2 }}>{resolvedTemplate.label}</p>
                  <p style={{ fontSize: 10, color: '#00b8ff', fontFamily: 'var(--font-mono)', letterSpacing: '0.08em' }}>
                    {TIER_LABELS[resolvedTemplate.tier] ?? resolvedTemplate.tier} tier · ~{resolvedTemplate.estimatedMinutes} min
                  </p>
                  {resolvedTemplate.focusTarget && (
                    <div style={{ marginTop: 6 }}>
                      <FocusBadge
                        focus={resolvedTemplate.focusTarget.label}
                        archetype={resolvedTemplate.focusTarget.archetype}
                        color="#00b8ff"
                      />
                    </div>
                  )}
                </div>
                <span style={{
                  fontSize: 10,
                  color: '#00b8ff',
                  background: '#091828',
                  border: '0.5px solid #0d2a46',
                  borderRadius: 3,
                  padding: '2px 6px',
                  fontFamily: 'var(--font-mono)',
                }}>
                  {resolvedTemplate.blocks.length} blocks
                </span>
              </div>
              {resolvedTemplate.blocks.map((block, i) => {
                const media = lookupExerciseMedia(block.exerciseName);
                const previewAsset = lookupExercisePosePreviewAsset(block.exerciseName);
                const previewMedia = previewAsset
                  ? { ...media, primaryMediaType: 'photo' as const, photoAsset: previewAsset }
                  : media;
                const blockLabel = getBlockLabel(resolvedTemplate.blocks, i);
                return (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      background: 'var(--color-bg2)',
                      border: '0.5px solid var(--color-b1)',
                      borderRadius: 6,
                      marginBottom: 8,
                    }}
                  >
                    <ExercisePostureCard media={previewMedia} mini />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: '#7ec8e8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{blockLabel}</span>
                      <div style={{ fontSize: 12, color: 'var(--color-text-1)', fontWeight: 600, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{block.exerciseName}</div>
                    </div>
                    <span style={{ fontSize: 10, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                      {block.sets}×{block.reps}
                    </span>
                  </div>
                );
              })}
              </div>
            </OrnateCard>
            {prescriptionReasoning && (
              <OrnateCard accent={themeColor}>
                <div style={{
                  background: 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  padding: 0,
                }}>
                <p style={{ fontSize: 10, color: '#00b8ff', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 4 }}>
                  // SYSTEM REASONING
                </p>
                <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
                  {prescriptionReasoning}
                </p>
                </div>
              </OrnateCard>
            )}
          </div>
        )}

        <div style={{ flex: 1, minHeight: 16 }} />

        <button
          className={styles.startBtn}
          style={{ background: color, opacity: starting ? 0.7 : 1 }}
          onClick={() => setLoadoutOpen(true)}
          disabled={starting}
        >
          <div className={styles.btnShimmer} />
          {starting ? 'Preparing session...' : mission.progress > 0 ? 'Continue mission' : 'Start session'}
        </button>
      </div>

      {loadoutOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 120,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
        }}>
          <div
            style={{ position: 'absolute', inset: 0, background: 'rgba(2, 5, 9, 0.78)' }}
            onClick={() => setLoadoutOpen(false)}
          />
          <div style={{
            position: 'relative',
            width: '100%',
            maxWidth: 460,
            maxHeight: '84vh',
            overflowY: 'auto',
            background: '#090812',
            borderTop: `1px solid ${color}50`,
            borderRadius: '18px 18px 0 0',
            padding: '18px 18px 28px',
          }}>
            <p style={{ fontSize: 10, color, fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', marginBottom: 8 }}>
              // Mission loadout
            </p>
            <h2 style={{ fontSize: 18, color: 'var(--color-text-primary)', marginBottom: 6 }}>
              Select equipment for this mission
            </h2>
            <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', lineHeight: 1.6, marginBottom: 14 }}>
              Only owned equipment appears here. Rank exams check ownership directly, but daily and weekly missions use your chosen loadout to build the exercise pool.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              <span style={{
                fontSize: 9,
                color: 'var(--color-text-muted)',
                fontFamily: 'var(--font-mono)',
                border: '0.5px solid #0d2a46',
                borderRadius: 999,
                padding: '4px 8px',
              }}>
                OWNED
              </span>
              {['common', 'uncommon', 'rare'].map((rarity) => (
                <span
                  key={rarity}
                  style={{
                    fontSize: 9,
                    color: EQUIPMENT_RARITY_COLORS[rarity as keyof typeof EQUIPMENT_RARITY_COLORS],
                    fontFamily: 'var(--font-mono)',
                    border: `0.5px solid ${EQUIPMENT_RARITY_COLORS[rarity as keyof typeof EQUIPMENT_RARITY_COLORS]}40`,
                    borderRadius: 999,
                    padding: '4px 8px',
                    textTransform: 'uppercase',
                  }}
                >
                  {rarity}
                </span>
              ))}
            </div>

            <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', marginBottom: 10, fontFamily: 'var(--font-mono)' }}>
              {selectedLoadout.length} / 2 selected{selectedLoadout.length >= 2 ? ' — selecting more replaces oldest' : ''}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {EQUIPMENT_ORDER
                .filter((itemId) =>
                  defaultInventory.ownedEquipmentItemIds.includes(itemId) &&
                  getEquipmentIdsForArchetype(mission?.workoutType).includes(itemId),
                )
                .map((itemId) => {
                const item = EQUIPMENT_CATALOG[itemId];
                const isSelected = selectedLoadout.includes(itemId);
                return (
                  <button
                    key={itemId}
                    type="button"
                    onClick={() => toggleLoadoutItem(itemId)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: isSelected ? `${item.accentColor}14` : '#050e1a',
                      border: `0.5px solid ${isSelected ? `${item.accentColor}80` : '#0d2a46'}`,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{
                      fontSize: 10,
                      fontFamily: 'var(--font-mono)',
                      color: item.accentColor,
                      letterSpacing: '0.08em',
                      border: `0.5px solid ${item.accentColor}40`,
                      borderRadius: 4,
                      padding: '4px 8px',
                      flexShrink: 0,
                    }}>
                      {item.code}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, color: 'var(--color-text-primary)', marginBottom: 2 }}>
                        {item.name}
                      </p>
                      <p style={{ fontSize: 10, color: 'var(--color-text-muted)', lineHeight: 1.4 }}>
                        {item.category} · {item.description}
                      </p>
                    </div>
                    <span style={{
                      fontSize: 9,
                      fontFamily: 'var(--font-mono)',
                      color: isSelected ? item.accentColor : 'var(--color-text-muted)',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      flexShrink: 0,
                    }}>
                      {isSelected ? 'selected' : 'optional'}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              className={styles.startBtn}
              style={{ background: color, opacity: starting ? 0.7 : 1 }}
              disabled={starting}
              onClick={() => void handleLaunch(normalizedSelectedLoadout)}
            >
              <div className={styles.btnShimmer} />
              {starting ? 'Generating session...' : 'Confirm loadout'}
            </button>
          </div>
        </div>
      )}

      {bodyFocusOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 120,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
        }}>
          <div
            style={{ position: 'absolute', inset: 0, background: 'rgba(2, 5, 9, 0.78)' }}
            onClick={() => setBodyFocusOpen(false)}
          />
          <div style={{
            position: 'relative',
            width: '100%',
            maxWidth: 460,
            maxHeight: '84vh',
            overflowY: 'auto',
            background: '#090812',
            borderTop: '1px solid #3a9aff50',
            borderRadius: '18px 18px 0 0',
            padding: '18px 18px 28px',
          }}>
            <p style={{ fontSize: 10, color: '#3a9aff', fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', marginBottom: 8 }}>
              // Full body session
            </p>
            <h2 style={{ fontSize: 18, color: 'var(--color-text-primary)', marginBottom: 6 }}>
              Choose your focus area
            </h2>
            <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
              The system will prioritize your chosen area while keeping the session balanced.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {getArchetypeConfig('full-body').subFocusOptions.map((option) => {
                const isSelected = selectedBodyFocus
                  ? selectedBodyFocus.id === option.id
                  : Boolean(option.systemPick);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedBodyFocus(option)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: isSelected ? '#3a9aff14' : '#050e1a',
                      border: `0.5px solid ${isSelected ? '#3a9aff80' : '#0d2a46'}`,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, color: isSelected ? '#7ec8e8' : 'var(--color-text-primary)', marginBottom: 2 }}>
                        {option.label}
                        {option.systemPick && (
                          <span style={{ fontSize: 9, color: '#00ff88', marginLeft: 8, fontFamily: 'var(--font-mono)' }}>
                            System pick
                          </span>
                        )}
                      </p>
                      <p style={{ fontSize: 10, color: 'var(--color-text-muted)', lineHeight: 1.4 }}>
                        {option.detail}
                      </p>
                    </div>
                    {isSelected && (
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
                        <circle cx="7" cy="7" r="6" stroke="#3a9aff" strokeWidth="1" />
                        <path d="M4 7 L6 9 L10 5" stroke="#3a9aff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              className={styles.startBtn}
              style={{ background: '#3a9aff', opacity: starting ? 0.7 : 1 }}
              disabled={starting}
              onClick={() => void handleBodyFocusConfirm()}
            >
              <div className={styles.btnShimmer} />
              {starting
                ? 'Generating session...'
                : `Start — ${(selectedBodyFocus ?? getBalancedFocusOption('full-body')).label}`}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
