import {boons,useAssessment} from '../../services/hunterAssessment';
import {applyProgram,loadTrainingProgress,setSummary,phases,type TrainingProgress} from '../../services/trainingProgram';
import { useMissionDay } from '../../services/useMissionDay';
import { Popup } from '../../components/Popup/Popup';
import controls from '../../components/Popup/Controls.module.css';
import { CheckCircle2, Circle, Dumbbell } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Subpage } from '../../components/Hub/Hub';
import a from '../arena/Arena.module.css';
import { ExercisePreview } from '../../components';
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
  buildDefaultMissionInventory,
  getEquipmentIdsForArchetype,
  normalizeMissionLoadoutItemIds,
} from '../../lib/equipmentCatalog';
import { hasMainWork, restrictedMoves } from '../../services/trainingRestrictions';
import { prepareStage, sessionMinutes } from '../../lib/plan';
import { TIER_LABELS } from '../../lib/formulas';
import { deriveGoalFromArchetype, resolveInitialFocusTarget } from '../../lib/sessionFocus';
import { services } from '../../services';
import {
  persistPreferredMissionLoadout,
  readAdaptationProfile,
  readFatigue,
  readProgression,
} from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import { useSessionStore } from '../../stores/useSessionStore';
import { readActiveRestrictions } from '../../services/sessionPersistence';
import styles from './MissionDetailScreen.module.css';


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
  const day=useMissionDay();
  return <Preview key={id+day} id={id}/>;
}

function Preview({id}:{id?:string}){
  const {data:assessment}=useAssessment();
  const userId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const navigate = useNavigate();
  const [restrictions] = useState(readActiveRestrictions);
  const [error, setError] = useState('');
  const rememberedFocusByArchetype = useSessionStore((s) => s.rememberedFocusByArchetype);

  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [resolvedTemplate, setResolvedTemplate] = useState<SessionTemplate | null>(null);
  const [prescriptionReasoning, setPrescriptionReasoning] = useState<string | null>(null);
  const [draft,setDraft]=useState<EquipmentItemId[]>();
  const [history,setHistory]=useState<TrainingProgress>();
  const [retry,setRetry]=useState(0);

  const progression = readProgression();
  const defaultInventory = useMemo(
    () => buildDefaultMissionInventory(progression.ownedEquipmentItemIds),
    [progression.ownedEquipmentItemIds],
  );
  const [selectedLoadout, setSelectedLoadout] = useState<EquipmentItemId[]>(
    () => progression.preferredMissionLoadoutItemIds,
  );

  function resolveMissionGoal(detail: MissionDetail) {
    if (detail.workoutType) return deriveGoalFromArchetype(detail.workoutType);
    return detail.statTargets.strength ? 'strength' : 'general';
  }

  const resolvePreviewFocusTarget = useCallback((detail: MissionDetail) => {
    if (!detail.workoutType) return null;
    return resolveInitialFocusTarget(
      detail.workoutType,
      progression.rank,
      rememberedFocusByArchetype[detail.workoutType] ?? null,
    );
  }, [progression.rank, rememberedFocusByArchetype]);

  const fatigue = readFatigue();
  const adaptationProfile = readAdaptationProfile();
  const fatigueState = fatigue.value <= 25
    ? 'Fresh'
    : fatigue.value <= 50
      ? 'Active'
      : fatigue.value <= 75
        ? 'Strained'
        : 'Overloaded';
  const tuningReasons: string[] = [];
  if (fatigueState === 'Strained') tuningReasons.push('Fatigue - volume reduced to avoid overtraining');
  if (fatigueState === 'Overloaded') tuningReasons.push('Overloaded - intensity significantly reduced');
  if (fatigueState === 'Fresh') tuningReasons.push('Fresh - full volume and intensity available');
  if (adaptationProfile.nextSessionTuning.repMultiplier > 1.0) tuningReasons.push('Progressive load - volume increased from recent easy feedback');
  if (adaptationProfile.nextSessionTuning.repMultiplier < 1.0) tuningReasons.push('Adaptive reduction - volume scaled back from difficulty feedback');
  if (tuningReasons.length === 0) tuningReasons.push('Baseline - no modifiers active');

  useEffect(() => {
    if (!id) return;
    const missionId = id;
    let cancelled = false;

    async function loadMission() {
      setError('');
      try {
        const [nextMission,progress] = await Promise.all([
          services.missions.getMissionDetail(missionId),loadTrainingProgress().catch(()=>undefined)
        ]);
        if (cancelled) return;
        setMission(nextMission);
        setHistory(progress);

        const goal = resolveMissionGoal(nextMission);
        const focusTarget = resolvePreviewFocusTarget(nextMission);
        const inventory = buildMissionInventory(selectedLoadout.filter(item => getEquipmentIdsForArchetype(nextMission.workoutType).includes(item)));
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
        const base = (nextMission.workoutType
          ? [rx.primary, ...rx.alternatives].find((entry) => entry.workoutType === nextMission.workoutType)
          : undefined) ?? rx.primary;
        const template=missionId==='daily-prescribed-session' && progress
          ?applyProgram(base,progress,readAdaptationProfile().nextSessionTuning.repMultiplier):base;
        const focus=nextMission.practiceStage;
        setResolvedTemplate(focus && !restrictedMoves([focus.move],restrictions).length
          ? prepareStage(template,focus.move,focus.achieved) : template);
        setPrescriptionReasoning(rx.reasoning ?? null);
      } catch {
        if (!cancelled) setError('Unable to load this mission. Please try again.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadMission();
    return () => {
      cancelled = true;
    };
  }, [id, retry, selectedLoadout, resolvePreviewFocusTarget, restrictions, userId]);

  function toggleLoadoutItem(itemId: EquipmentItemId) {
    if (itemId === 'bodyweight') return;
    setDraft((prev) => {
      if(!prev)return;
      if (prev.includes(itemId)) {
        return prev.filter((entry) => entry !== itemId);
      }
      return [...prev, itemId];
    });
  }

  async function saveLoadout() {
    if(!draft || starting)return;
    setStarting(true);
    try {
      await persistPreferredMissionLoadout(draft);
      if(draft!==selectedLoadout){
        setLoading(true);
        setResolvedTemplate(null);
        setSelectedLoadout(draft);
      }
      setDraft(undefined);
    } catch {setError('Could not save equipment. Please retry.');}
    finally {setStarting(false);}
  }

  const back = mission?.type==='weekly'?'/missions?tab=weekly':'/missions';
  if(loading || !mission)return <Subpage title="Workout preview" back={back}>
    {error?<button className={a.secondary} onClick={()=>setRetry(n=>n+1)}>{error} Retry</button>:<p>Loading your session…</p>}
  </Subpage>;
  const focus=mission.workoutType && boons[mission.workoutType];

  return (
    <Subpage title="Workout preview" back={back}>
      <section className={a.card+' '+a.accent}>
        <div className={a.head}>
          <span className={a.label}>{mission.type} mission · {Math.round(mission.progress*100)}% complete</span>
          <span className={a.tag}>{assessment?.reward?'Activity only today':`+${mission.xpReward} XP · ${mission.coinReward} Gold`}</span>
        </div>
        <h2>{mission.title}</h2>
        {mission.id==='daily-prescribed-session' && history && phases[history.week-1] &&
          <small>Week {history.week} · {phases[history.week-1].title} · {phases[history.week-1].detail}</small>}
        {resolvedTemplate && <p>{resolvedTemplate.focusTarget?.label ?? resolvedTemplate.label} · {TIER_LABELS[resolvedTemplate.tier]} · ~{sessionMinutes(resolvedTemplate.blocks)} min</p>}
        <div className={a.choices}>
          <button onClick={()=>{setDraft(selectedLoadout);setError('');}}>Edit equipment</button>
          <button onClick={()=>navigate('/session/focus',{state:{
            missionId:mission.id,archetype:mission.workoutType,goal:resolveMissionGoal(mission),loadoutItemIds:selectedLoadout,
          }})}>Change focus</button>
        </div>
        {!!restrictions.length && resolvedTemplate && <p role="status" className={a.danger}>
          {hasMainWork(resolvedTemplate.blocks) ? 'Review the exercises against your movement restrictions.' :
            'No main exercises remain with these restrictions. Choose a different session.'}
        </p>}
        {error && !draft && <button className={a.secondary} onClick={()=>setRetry(n=>n+1)}>{error} Retry</button>}
        {mission.type==='weekly' && mission.progress<1 && <small>{assessment?.reward?'Today’s reward was earned. Weekly credit resumes at midnight UTC+8.':mission.creditedToday
          ? 'Today already counts. Further sessions count as activity only. The next credit opens at midnight UTC+8.'
          : 'Each completed training day counts once per weekly goal. Reset at midnight UTC+8.'}</small>}
        {mission.type==='daily' && mission.progress>0 && mission.progress<1 && <small>Your best attempt is shown. Complete all blocks in one workout for the reward.</small>}
        <button className={a.action} disabled={starting || !resolvedTemplate || !hasMainWork(resolvedTemplate.blocks)}
          onClick={()=>navigate('/session/'+mission.id,{state:{template:resolvedTemplate,reviewed:true}})}>
          {starting ? 'Preparing session…' : assessment?.reward?'Train for activity only':mission.progress>=1?'Train again · reward claimed':mission.progress>0 && mission.type==='daily'?'Retry mission':mission.progress>0?'Continue mission':'Start session'}
        </button>
      </section>
      {resolvedTemplate && <section className={a.card}>
        <div className={a.head}><h2>Exercises</h2><small>{resolvedTemplate.blocks.length} blocks</small></div>
        {resolvedTemplate.blocks.map((block,i)=>(
          <div key={i} className={styles.block}>
            <ExercisePreview name={block.exerciseName} />
            <div><small>{getBlockLabel(resolvedTemplate.blocks,i)}</small>
              <h3>{block.exerciseName}</h3>
              {block.phase==='main' && history?.exercises.filter(e=>e.name===block.exerciseName && e.timed===(typeof block.reps==='string')).map(e=>
                <small key={e.name}>Last · {setSummary(e.entries[0],e.timed)} · Best set {e.best}{e.timed?'s':' reps'}</small>)}
              <span>{block.sets} × {block.reps}{block.sets>1 && ' · '+block.restSeconds+'s rest'}</span>
            </div>
          </div>
        ))}
      </section>}
      <details className={a.fold}>
        <summary>Mission goals &amp; rewards</summary>
        <p>{mission.description}</p>
        {mission.requirements.map(req=><p key={req}>{req}</p>)}
        {focus && <p>Dungeon bonus · {focus}</p>}
        <p>{mission.rewardPreview}</p>
      </details>
      <details className={a.fold}>
        <summary>Why this session?</summary>
        <p>Fatigue {Math.round(fatigue.value)}% · {fatigueState} · {progression.streakDays} day streak</p>
        {tuningReasons.map(reason=><p key={reason}>{reason}</p>)}
        {prescriptionReasoning && <p>{prescriptionReasoning}</p>}
      </details>

      {draft && (
        <Popup title="Mission equipment" icon={<Dumbbell />} onClose={() => {if(!starting){setDraft(undefined);setError('');}}}
          footer={<button className={controls.primary} disabled={starting} onClick={() => void saveLoadout()}>
            {starting ? 'Saving…' : 'Save equipment'}
          </button>}>
          <p className={controls.description}>
            Select the equipment you have. Saved choices also apply to future sessions.
          </p>
          <div className={controls.choices}>
            {EQUIPMENT_ORDER.filter(itemId =>
              defaultInventory.ownedEquipmentItemIds.includes(itemId) &&
              getEquipmentIdsForArchetype(mission.workoutType).includes(itemId)
            ).map(itemId => {
              const item = EQUIPMENT_CATALOG[itemId];
              const selected = itemId === 'bodyweight' || draft.includes(itemId);
              const Indicator = selected ? CheckCircle2 : Circle;
              return (
                <button key={itemId} type="button" aria-pressed={selected}
                  disabled={itemId === 'bodyweight' || starting} onClick={() => toggleLoadoutItem(itemId)}>
                  <strong>{item.name}
                    <small>{itemId === 'bodyweight' ? 'Always included' : item.description}</small>
                  </strong>
                  <Indicator size={22} aria-hidden />
                </button>
              );
            })}
          </div>
          {error && <p role="alert">{error}</p>}
        </Popup>
      )}
    </Subpage>
  );
}
