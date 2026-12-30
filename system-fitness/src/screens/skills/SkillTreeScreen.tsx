import { useState } from 'react';
import { ChevronRight, LockKeyhole, Plus, Sparkles } from 'lucide-react';
import { Link,useParams } from 'react-router-dom';
import { Subpage } from '../../components/Hub/Hub';
import { MECHANICAL_SKILLS, SKILL_CAPACITY, describePerks, gatePerks, skillStats } from '../../lib/mechanicalSkills';
import { computeSkillXpMultiplier } from '../../lib/formulas';
import { SKILL_ICON_MAP } from '../../lib/skillIconMap';
import { readProgression, setSkillEquipped } from '../../services/sessionPersistence';
import { hunterSkills } from './hunterSkills';
import a from '../arena/Arena.module.css';
import s from './Skills.module.css';

const tips:Record<string,string>={
  Strength:'Strength focus includes upper, lower and full body workouts.',
  Speed:'Speed focus includes HIIT, shoulders, arms and calves.',
  Stamina:'Stamina focus includes steady cardio and endurance sessions.',
  Discipline:'Streak bonuses apply when you start the day with the required streak.',
  Identity:'Training milestones unlock unique perks.',
};

export function SkillTreeScreen() {
  const { id, skillId } = useParams();
  const selected = id ?? skillId;
  const [progress] = useState(readProgression);
  const [equipped,setEquipped] = useState(progress.equippedSkillIds);
  const [saving,setSaving] = useState('');
  const [error,setError] = useState('');
  const capacity=SKILL_CAPACITY[progress.rank];
  const full=equipped.length>=capacity;
  const skills=hunterSkills(progress);
  const groups=[...new Set(skills.map(skill=>skill.path))];
  const [path,setPath]=useState(skills.find(skill=>skill.id===selected)?.path ?? 'Strength');
  const stats=describePerks(skillStats(equipped));
  const rates=(['strength','speed','stamina','discipline'] as const).map(stat=>
    Math.round((computeSkillXpMultiplier(stat,equipped,progress.streakDays)-1)*100));

  async function toggle(key:string) {
    if (saving) return;
    setSaving(key);
    setError('');
    try { setEquipped(await setSkillEquipped(key,!equipped.includes(key))); }
    catch { setError('Could not save your skills. Check your connection and try again.'); }
    finally { setSaving(''); }
  }

  return <Subpage title="Skill tree" back="/profile">
    <section className={a.card+' '+a.accent}>
      <div className={a.head}><h2>Active skills</h2><span className={a.tag}>{equipped.length} / {capacity} equipped</span></div>
      <div className={s.slots}>
        {equipped.map(key=>{
          const skill=skills.find(entry=>entry.id===key);
          return <button key={key} disabled={!!saving} aria-label={'Unequip '+(skill?.name??key)} onClick={()=>toggle(key)}>
            <Sparkles size={16}/>{skill?.name??key}<span>×</span>
          </button>;
        })}
        {!full && <span>{capacity-equipped.length} open {capacity-equipped.length===1?'slot':'slots'}</span>}
      </div>
      {stats?<div className={s.summary} aria-live="polite">
        <Link to="/arena/dungeon"><span>Next Dungeon Gate</span><ChevronRight size={16}/></Link>
        <strong>{stats}</strong>
        {rates.some(Boolean) && <details>
          <summary>Workout XP · +{Math.min(...rates)}{Math.min(...rates)!==Math.max(...rates)?'–'+Math.max(...rates):''}%</summary>
          {rates.map((rate,i)=><div key={i}>{['Strength','Speed','Stamina','Discipline'][i]} focus<b>+{rate}%</b></div>)}
          <small>Applied to base XP after fatigue on your daily rewarded workout.</small>
        </details>}
      </div>:<p>Equip a skill to see your bonuses. Your rank determines how many slots you have.</p>}
      {full && <small>Tap an equipped skill to free a slot.</small>}
    </section>
    {error && <p role="alert" className={a.danger}>{error}</p>}
    <div className={a.choices+' '+s.paths} role="group" aria-label="Skill paths">
      {groups.map(group=><button key={group} aria-pressed={path===group} onClick={()=>setPath(group)}>{group}</button>)}
    </div>
    <div className={s.intro}><div className={a.head}><h2>{path} path</h2><span className={a.label}>Level {progress.level}</span></div>
      <p>{tips[path]}</p></div>
    <div className={s.path}>
      {skills.filter(skill=>skill.path===path).map(skill=>{
        const active=equipped.includes(skill.id);
        const locked=!active && !skill.unlocked;
        const level=MECHANICAL_SKILLS.find(item=>item.id===skill.id)?.level;
        const Icon=SKILL_ICON_MAP[skill.id]??Sparkles;
        return <article key={skill.id} data-selected={skill.id===selected} data-active={active}>
          <span><Icon size={26}/></span>
          <div>
            <h3>{skill.name}</h3>
            <strong>{describePerks(gatePerks[skill.id])} in gates</strong>
            <p>{skill.description}</p>
            {locked && !level && <small>{skill.percent}% complete</small>}
          </div>
          <button aria-label={(active?'Remove ':'Equip ')+skill.name}
            disabled={!!saving || locked || (full && !active)} onClick={()=>toggle(skill.id)}>
            {saving===skill.id?'Saving…':active?'Remove':locked?<><LockKeyhole size={13}/>{level?'Lv. '+level:'Locked'}</>:<><Plus size={14}/>Equip</>}
          </button>
        </article>;
      })}
    </div>
    <p className={s.note}>Gate bonuses stack when you enter a dungeon. Your measured stats and Versus matches stay unchanged.</p>
  </Subpage>;
}
