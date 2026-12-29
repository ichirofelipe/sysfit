import { fitWorkout } from '../../lib/plan';
import { applyProgram, loadProgramRules } from '../../services/trainingProgram';
import { prepExercise, prepType } from '../../lib/examProgress';
import { MOVES, type Move } from '../../lib/trials';
import { restrictedMoves } from '../../services/trainingRestrictions';
import { workoutArt } from '../../lib/workoutArt';
import { Popup } from '../../components/Popup/Popup';
import controls from '../../components/Popup/Controls.module.css';
import { CheckCircle2, Circle, Crosshair, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { EquipmentItemId, FitnessGoal, SessionArchetype } from '../../domain/types';
import { buildDefaultMissionInventory, normalizeMissionLoadoutItemIds, getEquipmentIdsForArchetype } from '../../lib/equipmentCatalog';
import { useAuthStore } from '../../stores/useAuthStore';
import { services } from '../../services';
import { useSessionStore } from '../../stores/useSessionStore';
import { AnteriorBodyDiagram, PosteriorBodyDiagram } from '../../lib/bodyDiagrams';
import { getFocusDiagramConfig } from '../../lib/focusDiagramConfig';
import { markFocusUnlockSeen, readAdaptationProfile, readActiveRestrictions, readProgression } from '../../services/sessionPersistence';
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
import { Hub } from '../../components/Hub/Hub';
import a from '../arena/Arena.module.css';
import styles from './FocusSelectScreen.module.css';

interface LocationState {
  prepMove?:Move;
  missionId?: string;
  archetype?: SessionArchetype;
  goal?: FitnessGoal;
  loadoutItemIds?: EquipmentItemId[];
}

type Step = 'archetype' | 'sub-focus';

export function FocusSelectScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;
  const { missionId, archetype: presetArchetype, goal: presetGoal } = state;

  const progression = readProgression();
  const setFocusSelection = useSessionStore(s => s.setFocusSelection);
  const rememberedFocusByArchetype = useSessionStore(s => s.rememberedFocusByArchetype);
  const restrictions = readActiveRestrictions();
  const prep=missionId==='general-training' && state.prepMove && prepType[state.prepMove]===presetArchetype?state.prepMove:undefined;
  const paused=prep && restrictedMoves([prep],restrictions).length>0;

  const initialArchetype = presetArchetype ? getArchetypeConfig(presetArchetype) : SESSION_ARCHETYPES[0];
  const initialFocusTarget = resolveInitialFocusTarget(
    initialArchetype.id,
    progression.rank,
    rememberedFocusByArchetype[initialArchetype.id] ?? null,
  );

  const [step, setStep] = useState<Step>(presetArchetype ? 'sub-focus' : 'archetype');
  const [selectedArchetype, setSelectedArchetype] = useState<ArchetypeConfig>(initialArchetype);
  const [selectedSubFocus, setSelectedSubFocus] = useState<SubFocusOption | null>(
    getFocusOption(initialArchetype.id, initialFocusTarget.focusId) ?? getBalancedFocusOption(initialArchetype.id),
  );
  const userId = useAuthStore(s => s.currentUser?.id);
  const [budget,setBudget]=useState(0);
  const [error, setError] = useState('');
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
    setStep('sub-focus');
    setSelectedSubFocus(selectRememberedOrBalanced(arch.id));
  }

  function handleSubFocusSelect(option: SubFocusOption) {
    setSelectedSubFocus(option);
  }

  async function handleConfirm() {
    const focusOption = (prep?null:selectedSubFocus) ?? getBalancedFocusOption(archetypeConfig.id);
    const focusTarget = buildFocusTarget(archetypeConfig.id, focusOption.id);
    const inventoryBase = buildDefaultMissionInventory(progression.ownedEquipmentItemIds);
    const loadoutIds:EquipmentItemId[] = prep ? ['bodyweight'] : (state.loadoutItemIds?.length ? state.loadoutItemIds : progression.preferredMissionLoadoutItemIds)
      .filter(item => getEquipmentIdsForArchetype(archetypeConfig.id).includes(item));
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
      setFocusSelection(focusTarget, !prep);
      const score = await services.prescription.computeLiveScore(
        userId ?? 'guest',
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
      const template=missionId==='daily-prescribed-session'
        ?applyProgram(prescription.primary,await loadProgramRules(),readAdaptationProfile().nextSessionTuning.repMultiplier)
        :fitWorkout(prescription.primary,budget);
      if(prep && (paused || template.blocks.find(b=>b.phase==='main')?.exerciseName!==prepExercise[prep])){
        setError('This movement is unavailable. Review your restrictions or choose another workout.');
        return;
      }
      navigate(`/session/${missionId ?? 'focus-session'}`, {
        state: { template },
      });
    } catch {
      setError('Could not generate a workout. Please try again.');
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
      setStep('archetype');
      setSelectedSubFocus(selectRememberedOrBalanced(selectedArchetype.id));
      return;
    }

    navigate(-1);
  }

  const focus = selectedSubFocus ?? getBalancedFocusOption(archetypeConfig.id);
  const diagram = getFocusDiagramConfig(archetypeConfig.id, focus.id);
  const Body = diagram.view === 'posterior' ? PosteriorBodyDiagram : AnteriorBodyDiagram;

  function dismissFocusUnlock() {
    markFocusUnlockSeen();
    setShowFocusUnlock(false);
  }

  return (
    <Hub>
      <div className={styles.content}>
        <button className={a.back} onClick={handleBack}>← {presetArchetype || step==='archetype'?'Back':'Session types'}</button>
        {step==='archetype'?<>
          <h1>Choose a workout</h1>
          <div className={controls.choices}>
            {SESSION_ARCHETYPES.map(arch=><button key={arch.id} onClick={()=>handleArchetypeSelect(arch)}>
              <img className={styles.thumbnail} src={workoutArt(arch.id)} width="90" height="60" alt=""/>
              <strong>{arch.label}<small>{arch.subtitle}</small></strong><ChevronRight size={20}/>
            </button>)}
          </div>
        </>:<>
          {prep?<section className={a.card+' '+a.accent}>
            <span className={a.label}>Rank preparation · Bodyweight</span>
            <h1>{MOVES[prep].name}</h1>
            <p>Your first main exercise is {prepExercise[prep]}. Finish the session, then use a camera check to measure progress.</p>
            {paused && <p role="alert">This movement is paused by your restrictions.</p>}
          </section>:<><section className={styles.focus}>
            <div>
              <span className={a.label}>Choose a focus</span>
              <h1>{archetypeConfig.label}</h1>
              <p>{focus.label}</p>
            </div>
            <Body highlightZones={diagram.zones} color="#5fdcff" size={96}/>
          </section>
          <div className={controls.choices}>
            {archetypeConfig.subFocusOptions.map(option=>{
              const active=option.id===focus.id;
              const Icon=active?CheckCircle2:Circle;
              return <button key={option.id} aria-pressed={active} onClick={()=>handleSubFocusSelect(option)}>
                <strong>{option.label}<small>{option.detail}</small></strong><Icon size={20}/>
              </button>;
            })}
          </div>
          </>}
          {missionId==='general-training' && <>
            <h2>Time available</h2>
            <div className={a.choices}>{[0,5,15,30].map(n=><button key={n} aria-pressed={budget===n}
              onClick={()=>setBudget(n)}>{n?n+' min':'Full'}</button>)}</div>
            {!!budget && <small>Approximate time. Warm-up, rest and cool-down stay in the plan.</small>}
          </>}
          {error && <p className={a.danger} role="alert">{error}</p>}
          {!!restrictions.length && <p>Movement restrictions apply. Review the exercises before starting.</p>}
          <button className={a.action} disabled={submitting || paused} onClick={()=>void handleConfirm()}>
            {submitting?'Preparing session…':'Preview workout'}<ChevronRight/>
          </button>
        </>}
      </div>
      {showFocusUnlock && (
        <Popup title="Focus selection unlocked" icon={<Crosshair />} onClose={dismissFocusUnlock}
          footer={<button className={controls.primary} onClick={dismissFocusUnlock}>Got it</button>}>
          <p className={controls.description}>
            You can now prioritize a muscle group for each session. Choose a focus for today or keep your session balanced.
          </p>
        </Popup>
      )}
    </Hub>
  );
}
