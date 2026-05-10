import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { EquipmentItemId, FitnessGoal, SessionArchetype } from '../../domain/types';
import { buildDefaultMissionInventory, normalizeMissionLoadoutItemIds, getEquipmentIdsForArchetype, EQUIPMENT_CATALOG, EQUIPMENT_ORDER } from '../../lib/equipmentCatalog';
import { services } from '../../services';
import { useSessionStore } from '../../stores/useSessionStore';
import { AnteriorBodyDiagram, PosteriorBodyDiagram, getFocusDiagramConfig } from '../../lib/bodyDiagrams';
import { markFocusUnlockSeen, readActiveRestrictions, readProgression } from '../../services/sessionPersistence';
import {
  SESSION_ARCHETYPES,
  buildFocusTarget,
  deriveGoalFromArchetype,
  getArchetypeConfig,
  getBalancedFocusOption,
  getFocusOption,
  resolveInitialFocusTarget,
  type ArchetypeConfig,
  type SubFocusOption,
} from '../../lib/sessionFocus';
import styles from './FocusSelectScreen.module.css';

interface LocationState {
  missionId?: string;
  archetype?: SessionArchetype;
  goal?: FitnessGoal;
  loadoutItemIds?: EquipmentItemId[];
}

type Step = 'archetype' | 'equipment' | 'sub-focus';

export function FocusSelectScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;
  const { missionId, archetype: presetArchetype, goal: presetGoal } = state;

  const progression = readProgression();
  const setFocusSelection = useSessionStore(s => s.setFocusSelection);
  const rememberedFocusByArchetype = useSessionStore(s => s.rememberedFocusByArchetype);
  const restrictions = readActiveRestrictions();

  const initialArchetype = presetArchetype ? getArchetypeConfig(presetArchetype) : SESSION_ARCHETYPES[0];
  const initialFocusTarget = resolveInitialFocusTarget(
    initialArchetype.id,
    progression.rank,
    rememberedFocusByArchetype[initialArchetype.id] ?? null,
  );

  const [step, setStep] = useState<Step>('archetype');
  const [selectedArchetype, setSelectedArchetype] = useState<ArchetypeConfig>(initialArchetype);
  const [selectedSubFocus, setSelectedSubFocus] = useState<SubFocusOption | null>(
    getFocusOption(initialArchetype.id, initialFocusTarget.focusId) ?? getBalancedFocusOption(initialArchetype.id),
  );
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentItemId[]>(
    () => {
      const owned = buildDefaultMissionInventory(progression.ownedEquipmentItemIds).ownedEquipmentItemIds;
      return owned.slice(0, 2);
    },
  );
  const [submitting, setSubmitting] = useState(false);
  const [showFocusUnlock, setShowFocusUnlock] = useState(() => {
    return progression.rank === 'C' && !progression.hasSeenFocusUnlockNotification;
  });

  const archetypeConfig = selectedArchetype;

  function selectRememberedOrBalanced(arch: SessionArchetype): SubFocusOption {
    const initialTarget = resolveInitialFocusTarget(
      arch,
      progression.rank,
      rememberedFocusByArchetype[arch] ?? null,
    );
    return getFocusOption(arch, initialTarget.focusId) ?? getBalancedFocusOption(arch);
  }

  function handleArchetypeSelect(arch: ArchetypeConfig) {
    setSelectedArchetype(arch);
    setSelectedSubFocus(selectRememberedOrBalanced(arch.id));
  }

  function handleContinueToSubFocus() {
    const needsEquipmentStep = !state.loadoutItemIds || state.loadoutItemIds.length === 0;
    if (needsEquipmentStep) {
      setStep('equipment');
    } else {
      setStep('sub-focus');
    }
  }

  function handleSubFocusSelect(option: SubFocusOption) {
    setSelectedSubFocus(option);
  }

  function toggleEquipmentItem(itemId: EquipmentItemId) {
    setSelectedEquipment((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((e) => e !== itemId);
      }
      if (prev.length >= 2) {
        return [...prev.slice(1), itemId];
      }
      return [...prev, itemId];
    });
  }

  async function handleConfirm() {
    const focusOption = selectedSubFocus ?? getBalancedFocusOption(archetypeConfig.id);
    const focusTarget = buildFocusTarget(archetypeConfig.id, focusOption.id);
    const inventoryBase = buildDefaultMissionInventory(progression.ownedEquipmentItemIds);
    const loadoutIds = (state.loadoutItemIds && state.loadoutItemIds.length > 0)
      ? state.loadoutItemIds
      : selectedEquipment.length > 0
        ? selectedEquipment
        : inventoryBase.preferredMissionLoadoutItemIds;
    const inventory = {
      ...inventoryBase,
      preferredMissionLoadoutItemIds: normalizeMissionLoadoutItemIds(
        inventoryBase.ownedEquipmentItemIds,
        loadoutIds,
      ),
    };
    const goal = presetGoal ?? deriveGoalFromArchetype(archetypeConfig.id);

    setSubmitting(true);
    try {
      setFocusSelection(focusTarget, true);
      const score = await services.prescription.computeLiveScore(
        'guest',
        goal,
        inventory,
        restrictions,
      );
      const prescription = await services.prescription.prescribeSession(
        score,
        goal,
        inventory,
        restrictions,
        focusTarget,
      );
      navigate(`/session/${missionId ?? 'focus-session'}`, {
        state: { template: prescription.primary },
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleBack() {
    if (presetArchetype) {
      navigate(-1);
      return;
    }

    if (step === 'sub-focus') {
      const needsEquipmentStep = !state.loadoutItemIds || state.loadoutItemIds.length === 0;
      setStep(needsEquipmentStep ? 'equipment' : 'archetype');
      setSelectedSubFocus(selectRememberedOrBalanced(selectedArchetype.id));
      return;
    }

    if (step === 'equipment') {
      setStep('archetype');
      return;
    }

    navigate(-1);
  }

  const accent = archetypeConfig.accentColor;

  return (
    <div className={styles.screen}>
      <div className={`${styles.corner} ${styles.tl}`} />
      <div className={`${styles.corner} ${styles.tr}`} />
      <div className={`${styles.corner} ${styles.bl}`} />
      <div className={`${styles.corner} ${styles.br}`} />

      <div className={styles.scroll}>
        <div className={styles.pad}>
          <button className={styles.backBtn} onClick={handleBack}>
            {presetArchetype ? '← Back' : step === 'archetype' ? '← Back' : '← Change session type'}
          </button>

          {step === 'archetype' ? (
            <>
              <p className={styles.sysTag}>// Choose session type</p>
              <h1 className={styles.heading}>What are you training today?</h1>
              <p className={styles.sub}>Select a session type, then choose which area the system should prioritize.</p>

              <div className={styles.archList}>
                {SESSION_ARCHETYPES.map(arch => {
                  const isSelected = selectedArchetype.id === arch.id;
                  return (
                    <button
                      key={arch.id}
                      className={`${styles.archCard} ${isSelected ? styles.archCardSel : ''}`}
                      onClick={() => handleArchetypeSelect(arch)}
                    >
                      <ArchetypeIcon id={arch.id} active={isSelected} accent={arch.accentColor} />
                      <div className={styles.archText}>
                        <p
                          className={styles.archLabel}
                          style={{ color: isSelected ? (arch.accentColor === '#00ff88' ? '#5DCAA5' : '#7ec8e8') : '#555' }}
                        >
                          {arch.label}
                        </p>
                        <p
                          className={styles.archSub}
                          style={{ color: isSelected ? '#0d2a46' : '#0d2a46' }}
                        >
                          {arch.subtitle}
                        </p>
                      </div>
                      <div
                        className={styles.archCheck}
                        style={isSelected ? { background: arch.accentColor, borderColor: arch.accentColor } : undefined}
                      >
                        {isSelected && (
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                            <path d="M2 5 L4 7 L8 3" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className={styles.selectionHint}>
                <p>{selectedArchetype.label} selected. Choose your focus area next - or let the system keep it balanced.</p>
              </div>

              <button className={styles.primaryBtn} onClick={handleContinueToSubFocus}>
                Choose focus area →
                <span className={styles.shimmer} />
              </button>
            </>
          ) : step === 'equipment' ? (
            <>
              <p className={styles.sysTag}>// Choose equipment</p>
              <h1 className={styles.heading}>What equipment are you using?</h1>
              <p className={styles.sub}>Select up to 2 items. Selecting a 3rd replaces the oldest choice.</p>

              <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', marginBottom: 12, fontFamily: 'var(--font-mono)' }}>
                {selectedEquipment.length} / 2 selected
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                {(() => {
                  const ownedIds = buildDefaultMissionInventory(progression.ownedEquipmentItemIds).ownedEquipmentItemIds;
                  const archetypeIds = getEquipmentIdsForArchetype(selectedArchetype.id);
                  return EQUIPMENT_ORDER
                    .filter((id) => ownedIds.includes(id) && archetypeIds.includes(id))
                    .map((itemId) => {
                      const item = EQUIPMENT_CATALOG[itemId];
                      const isSelected = selectedEquipment.includes(itemId);
                      return (
                        <button
                          key={itemId}
                          type="button"
                          onClick={() => toggleEquipmentItem(itemId)}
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
                            <p style={{ fontSize: 12, color: 'var(--color-text-primary)', marginBottom: 2 }}>{item.name}</p>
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
                    });
                })()}
              </div>

              <button
                className={styles.primaryBtn}
                style={{ background: accent }}
                onClick={() => setStep('sub-focus')}
              >
                Choose focus area →
                <span className={styles.shimmer} />
              </button>
            </>
          ) : (
            <>
              <div className={styles.subFocusHeader}>
                <div className={styles.archIcon} style={{ borderColor: accent }}>
                  <ArchetypeIcon id={archetypeConfig.id} active accent={accent} size={14} />
                </div>
                <h1 className={styles.heading} style={{ margin: 0 }}>{archetypeConfig.label}</h1>
              </div>

              <p className={styles.sysTag}>// Select your focus</p>
              <p className={styles.sub} style={{ marginBottom: 16 }}>
                The system will prioritize your chosen area, but supporting work still stays in the session for balance and safety.
              </p>

              {(() => {
                const activeFocus = selectedSubFocus ?? getBalancedFocusOption(archetypeConfig.id);
                const diagramConfig = getFocusDiagramConfig(archetypeConfig.id, activeFocus.id);
                const DiagramComponent = diagramConfig.view === 'posterior' ? PosteriorBodyDiagram : AnteriorBodyDiagram;
                return (
                  <div className={styles.diagramPanel}>
                    <div className={styles.diagramViewLabel}>
                      {diagramConfig.view === 'posterior' ? '// POSTERIOR VIEW' : '// ANTERIOR VIEW'}
                    </div>
                    <DiagramComponent
                      highlightZones={diagramConfig.zones}
                      color={accent}
                      size={100}
                    />
                    <div className={styles.diagramZoneHint} style={{ color: accent }}>
                      {diagramConfig.zones.includes('full-body')
                        ? 'Full body activation'
                        : diagramConfig.zones
                            .map(z => z.charAt(0).toUpperCase() + z.slice(1))
                            .join(' · ')}
                    </div>
                  </div>
                );
              })()}

              <div className={styles.focusList}>
                {archetypeConfig.subFocusOptions.map(option => {
                  const defaultOption = getBalancedFocusOption(archetypeConfig.id);
                  const currentOption = selectedSubFocus ?? defaultOption;
                  const isSelected = currentOption.id === option.id;
                  const isSystemPick = option.systemPick;
                  const borderColor = isSystemPick ? '#00ff88' : isSelected ? accent : '#0d2a46';
                  const background = isSystemPick ? '#04100a' : isSelected ? '#091828' : '#050e1a';

                  return (
                    <button
                      key={option.id}
                      className={styles.focusCard}
                      style={{ borderColor, background }}
                      onClick={() => handleSubFocusSelect(option)}
                    >
                      <div className={styles.focusInfo}>
                        <div className={styles.focusLabelRow}>
                          <p
                            className={styles.focusLabel}
                            style={{ color: isSystemPick ? '#5DCAA5' : isSelected ? '#7ec8e8' : '#555' }}
                          >
                            {option.label}
                          </p>
                          {isSystemPick && <span className={styles.systemPickBadge}>System pick</span>}
                        </div>
                        <p
                          className={styles.focusDetail}
                          style={{ color: isSystemPick ? '#0a2015' : isSelected ? '#0d2a46' : '#0d2a46' }}
                        >
                          {option.detail}
                        </p>
                      </div>
                      <div
                        className={styles.focusCheck}
                        style={isSelected || (isSystemPick && !selectedSubFocus)
                          ? { background: isSystemPick ? '#00ff88' : accent, borderColor: isSystemPick ? '#00ff88' : accent }
                          : { borderColor: isSystemPick ? '#00ff88' : '#0d2a46' }}
                      >
                        {(isSelected || (isSystemPick && !selectedSubFocus)) && (
                          <svg width="9" height="9" viewBox="0 0 10 10" fill="none">
                            <path d="M2 5 L4 7 L8 3" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                className={styles.primaryBtn}
                style={{ background: accent }}
                disabled={submitting}
                onClick={() => void handleConfirm()}
              >
                {submitting
                  ? 'Generating session...'
                  : `Confirm focus - ${(selectedSubFocus ?? getBalancedFocusOption(archetypeConfig.id)).label}`}
                <span className={styles.shimmer} />
              </button>
            </>
          )}

          <div style={{ height: 24 }} />
        </div>
      </div>

      {showFocusUnlock && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 100 }}
            onClick={() => { markFocusUnlockSeen(); setShowFocusUnlock(false); }}
          />
          <div style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 101,
            background: '#050e1a',
            borderTop: '1px solid #00ff8840',
            borderRadius: '16px 16px 0 0',
            padding: '24px 20px 32px',
          }}>
            <p style={{
              fontSize: 10,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.15em',
              color: '#00ff88',
              marginBottom: 12,
            }}>
              // FOCUS SELECTION UNLOCKED
            </p>
            <p style={{ fontSize: 14, color: '#7ec8e8', lineHeight: 1.6, marginBottom: 8 }}>
              You can now choose a specific muscle group to prioritize in each session.
            </p>
            <p style={{ fontSize: 12, color: '#0d2a46', lineHeight: 1.6, marginBottom: 20 }}>
              At Rank E and D the system built your base with balanced training. You can now direct that foundation. The balanced option remains pre-selected - choose specificity when you are ready.
            </p>
            <button
              onClick={() => { markFocusUnlockSeen(); setShowFocusUnlock(false); }}
              style={{
                width: '100%',
                padding: '14px',
                border: '1px solid #00ff8860',
                borderRadius: 8,
                background: '#00ff8815',
                color: '#5DCAA5',
                fontSize: 13,
                fontFamily: 'var(--font-mono)',
                letterSpacing: '0.08em',
                cursor: 'pointer',
              }}
            >
              Got it
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ArchetypeIcon({ id, active, accent, size = 18 }: {
  id: SessionArchetype;
  active: boolean;
  accent: string;
  size?: number;
}) {
  const color = active ? (accent === '#00ff88' ? '#5DCAA5' : '#7ec8e8') : '#0d2a46';

  return (
    <div
      className={styles.iconWrap}
      style={{
        background: active ? '#091828' : '#09091a',
        borderColor: active ? accent : '#0d2a46',
        width: size === 14 ? 28 : 36,
        height: size === 14 ? 28 : 36,
        borderRadius: size === 14 ? 6 : 7,
      }}
    >
      {id === 'upper-body' && (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
          <circle cx="10" cy="5" r="3" stroke={color} strokeWidth="1.2" />
          <path d="M4 18 Q4 11 10 11 Q16 11 16 18" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
          <line x1="4" y1="11" x2="2" y2="14" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
          <line x1="16" y1="11" x2="18" y2="14" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )}
      {id === 'lower-body' && (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
          <circle cx="10" cy="5" r="3" stroke={color} strokeWidth="1.2" />
          <path d="M5 12 L5 18 M10 11 L10 18 M15 12 L15 18" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M5 18 Q7.5 15 10 18 Q12.5 15 15 18" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )}
      {id === 'full-body' && (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
          <circle cx="10" cy="5" r="3" stroke={color} strokeWidth="1.2" />
          <path d="M4 18 Q4 11 10 11 Q16 11 16 18" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M4 13 L2 11 M16 13 L18 11" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )}
      {id === 'core-stability' && (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
          <rect x="5" y="8" width="10" height="8" rx="2" fill="none" stroke={color} strokeWidth="1.2" />
          <path d="M7 8 V6 Q10 3 13 6 V8" fill="none" stroke={color} strokeWidth="1.2" />
        </svg>
      )}
      {id === 'cardio-endurance' && (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
          <path d="M3 14 Q8 6 10 8 Q12 10 17 4" stroke={color} strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <circle cx="3" cy="14" r="2" fill={color} />
        </svg>
      )}
      {id === 'mobility-recovery' && (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
          <path d="M5 8 Q10 3 15 8" stroke={color} strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <path d="M5 12 Q10 17 15 12" stroke={color} strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <line x1="10" y1="3" x2="10" y2="17" stroke={color} strokeWidth="1" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}
