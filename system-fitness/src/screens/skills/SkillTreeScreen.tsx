import { useState } from 'react';
import { Check, LockKeyhole, Plus, Sparkles } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Subpage } from '../../components/Hub/Hub';
import { MECHANICAL_SKILLS, SKILL_CAPACITY } from '../../lib/mechanicalSkills';
import { readProgression, setSkillEquipped } from '../../services/sessionPersistence';
import { hunterSkills } from './hunterSkills';
import a from '../arena/Arena.module.css';
import s from './Skills.module.css';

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
      <p>{full?'Remove an active skill to free a slot.':'Equip a skill to activate it. Your rank determines how many slots you have.'}</p>
    </section>
    {error && <p role="alert" className={a.danger}>{error}</p>}
    <div className={a.choices} role="group" aria-label="Skill paths">
      {groups.map(group=><button key={group} aria-pressed={path===group} onClick={()=>setPath(group)}>{group}</button>)}
    </div>
    <div className={a.head}><h2>{path} path</h2><span className={a.label}>Level {progress.level}</span></div>
    <div className={s.path}>
      {skills.filter(skill=>skill.path===path).map(skill=>{
        const active=equipped.includes(skill.id);
        const locked=!active && !skill.unlocked;
        const level=MECHANICAL_SKILLS.find(item=>item.id===skill.id)?.level;
        return <article key={skill.id} data-selected={skill.id===selected} data-active={active}>
          <span>{locked?<LockKeyhole size={19}/>:active?<Check size={20}/>:<Sparkles size={20}/>}</span>
          <div>
            <h3>{skill.name}</h3>
            <p>{skill.description}</p>
            {locked && !level && <small>{skill.percent}% complete</small>}
          </div>
          <button aria-label={(active?'Remove ':'Equip ')+skill.name}
            disabled={!!saving || locked || (full && !active)} onClick={()=>toggle(skill.id)}>
            {saving===skill.id?'Saving…':active?'Remove':locked?level?'Lv. '+level:'Locked':<><Plus size={14}/>Equip</>}
          </button>
        </article>;
      })}
    </div>
    {path==='Identity' && <p className={a.label}>More identities appear as you train.</p>}
  </Subpage>;
}
