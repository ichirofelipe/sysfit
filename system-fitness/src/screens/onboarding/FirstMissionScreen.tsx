import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, CornerBrackets, ScanLines } from '../../components';
import type { FitnessGoal, WorkoutPrescription } from '../../domain/types';
import { buildDefaultMissionInventory } from '../../lib/equipmentCatalog';
import { TIER_COLORS, TIER_LABELS, TIER_SESSION_RULES } from '../../lib/formulas';
import { services } from '../../services';
import { readProgression, readTrustBadge } from '../../services/sessionPersistence';
import { completeSupabaseOnboarding } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './FirstMissionScreen.module.css';

const WORKOUT_TYPE_LABEL: Record<string, string> = {
  'upper-body': 'Upper Body',
  'lower-body': 'Lower Body',
  'full-body': 'Full Body',
  'core-stability': 'Core Stability',
  'cardio-endurance': 'Cardio Endurance',
  'mobility-recovery': 'Mobility & Recovery',
};

export function FirstMissionScreen() {
  const navigate = useNavigate();
  const profileInput = useOnboardingStore((state) => state.profileInput);
  const trainingHistory = useOnboardingStore((state) => state.trainingHistory);
  const restrictions = useOnboardingStore((state) => state.restrictions);
  const assessmentResult = useOnboardingStore((state) => state.assessmentResult);
  const setPrescriptionScore = useOnboardingStore((state) => state.setPrescriptionScore);
  const setPrescription = useOnboardingStore((state) => state.setPrescription);
  const resetOnboarding = useOnboardingStore((state) => state.resetOnboarding);
  const currentUser = useAuthStore((state) => state.currentUser);
  const setUser = useAuthStore((state) => state.setUser);

  const [rx, setRx] = useState<WorkoutPrescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const [activationError, setActivationError] = useState('');

  useEffect(() => {
    async function compute() {
      if (!profileInput || !trainingHistory || !assessmentResult) {
        setLoading(false);
        return;
      }

      const progression = readProgression();
      const equipment = buildDefaultMissionInventory(progression.ownedEquipmentItemIds);
      const goal = (profileInput.fitnessGoal ?? 'general') as FitnessGoal;
      const score = await services.prescription.computeInitialScore(
        {
          age: profileInput.age ?? 25,
          heightCm: profileInput.heightCm ?? 175,
          weightKg: profileInput.weightKg ?? 70,
          sex: profileInput.sex ?? 'other',
        },
        goal,
        trainingHistory,
        equipment,
        assessmentResult.stats,
        restrictions,
      );
      setPrescriptionScore(score);

      const prescription = await services.prescription.prescribeSession(score, goal, equipment, restrictions);
      setPrescription(prescription);
      setRx(prescription);
      setSelectedId(prescription.primary.id);
      setLoading(false);
    }

    void compute();
  }, [assessmentResult, profileInput, restrictions, setPrescription, setPrescriptionScore, trainingHistory]);

  async function ensureOnboardingComplete() {
    if (currentUser?.onboardingComplete) {
      return;
    }

    if (!currentUser || !profileInput || !assessmentResult) {
      throw new Error('Your onboarding profile is incomplete. Please sign in again and restart calibration.');
    }

    setActivating(true);
    setActivationError('');

    try {
      const updatedUser = await completeSupabaseOnboarding({
        userId: currentUser.id,
        name: currentUser.name,
        age: profileInput.age ?? 0,
        sex: profileInput.sex ?? 'other',
        heightCm: profileInput.heightCm ?? 0,
        weightKg: profileInput.weightKg ?? 0,
        fitnessGoal: (profileInput.fitnessGoal ?? 'general') as FitnessGoal,
        assessmentResult,
        restrictions,
        trustBadge: readTrustBadge(),
      });
      setUser(updatedUser);
      resetOnboarding();
    } catch (e) {
      setActivationError(e instanceof Error ? e.message : 'Failed to activate your hunter profile.');
      throw e;
    } finally {
      setActivating(false);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <ScanLines />
          <CornerBrackets color="#00b8ff" />
          <p className={styles.sysTag}>System - computing prescription</p>
          <h1 className={styles.heading}>Analyzing your data...</h1>
          <p className={styles.sub}>The system is building your training profile.</p>
        </div>
      </AppShell>
    );
  }

  if (!rx) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <ScanLines />
          <CornerBrackets color="#00b8ff" />
          <p className={styles.sysTag}>System - mission dispatch</p>
          <h1 className={styles.heading}>First missions assigned</h1>
          <p className={styles.sub}>The system has queued your initial sessions.</p>
          <button
            className={styles.enterBtn}
            onClick={async () => {
              try {
                await ensureOnboardingComplete();
                navigate('/home', { replace: true });
              } catch {
                // Error is rendered below.
              }
            }}
          >
            <span className={styles.shimmer} />
            {activating ? 'Activating...' : 'Enter the system'}
          </button>
          {activationError && (
            <p style={{ marginTop: 14, fontSize: 11, color: '#ff7a7a', lineHeight: 1.6 }}>
              {activationError}
            </p>
          )}
        </div>
      </AppShell>
    );
  }

  const tierColor = TIER_COLORS[rx.tier];
  const tierLabel = TIER_LABELS[rx.tier];
  const rules = TIER_SESSION_RULES[rx.tier];
  const allSessions = [rx.primary, ...rx.alternatives];

  return (
    <AppShell>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color={tierColor} />
        <p className={styles.sysTag}>System - session prescription</p>
        <h1 className={styles.heading}>Your first training session</h1>
        <p className={styles.sub}>
          Based on your calibration and training history, the system has prescribed
          your initial session. Select one to begin.
        </p>

        <div className={styles.notice}>
          <span className={styles.noticeGlyph}>[sys]</span>
          <p className={styles.noticeText}>
            Tier: <strong style={{ color: tierColor }}>{tierLabel}</strong> -{' '}
            {rules.durationMinRange[0]}-{rules.durationMinRange[1]} min -{' '}
            {rules.blocks} blocks - RPE {rules.rpeRange[0]}-{rules.rpeRange[1]} -{' '}
            {rules.intensity}
          </p>
        </div>

        <div className={styles.missionList}>
          {allSessions.map((session, index) => {
            const isSelected = selectedId === session.id;
            const color = index === 0 ? tierColor : '#7ec8e8';
            const tag = index === 0 ? 'Recommended' : `Alternative ${index}`;

            return (
              <div
                key={session.id}
                className={styles.missionCard}
                style={{ borderColor: isSelected ? color : undefined, opacity: isSelected ? 1 : 0.7 }}
                onClick={() => setSelectedId(session.id)}
              >
                <div className={styles.missionAccent} style={{ background: color }} />
                <div className={styles.missionInfo}>
                  <p className={styles.missionType} style={{ color }}>{tag}</p>
                  <p className={styles.missionName}>{session.label}</p>
                  <p style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 8, lineHeight: 1.5 }}>
                    {session.description}
                  </p>
                  <div className={styles.missionBar}>
                    <div className={styles.missionBarFill} style={{ background: color, width: '0%' }} />
                  </div>
                  <div className={styles.missionFooter}>
                    <span className={styles.pill} style={{ background: `${color}22`, color }}>
                      {WORKOUT_TYPE_LABEL[session.workoutType] ?? session.workoutType}
                    </span>
                    <span
                      className={styles.pill}
                      style={{ background: 'var(--color-bg-elevated)', color: 'var(--color-text-muted)' }}
                    >
                      ~{session.estimatedMinutes} min
                    </span>
                    <span
                      className={styles.pill}
                      style={{ background: 'var(--color-bg-elevated)', color: 'var(--color-text-muted)' }}
                    >
                      {session.blocks.length} blocks
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p style={{ fontSize: 11, color: 'var(--color-text-muted)', lineHeight: 1.5, marginBottom: 16 }}>
          {rx.reasoning}
        </p>

        <button
          className={styles.enterBtn}
          disabled={activating}
          onClick={async () => {
            try {
              await ensureOnboardingComplete();
              const selected = allSessions.find((session) => session.id === selectedId) ?? rx.primary;
              navigate('/session/first-prescribed-session', { replace: true, state: { template: selected } });
            } catch {
              // Error is rendered below.
            }
          }}
        >
          <span className={styles.shimmer} />
          {activating ? 'Activating...' : 'Start first session'}
        </button>

        {activationError && (
          <p style={{ marginTop: 14, fontSize: 11, color: '#ff7a7a', lineHeight: 1.6 }}>
            {activationError}
          </p>
        )}
      </div>
    </AppShell>
  );
}
