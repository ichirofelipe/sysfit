import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, LockKeyhole, CircleCheck } from 'lucide-react';
import { OrnateCard } from '../../components';
import { xpForLevel } from '../../lib/formulas';
import { useDemoSkills } from '../../lib/demoHunter';
import { MECHANICAL_SKILLS,describePerks,gatePerks } from '../../lib/mechanicalSkills';
import { readProgression } from '../../services/sessionPersistence';
import { RANK_TITLES } from '../../services/supabaseProgression';
import s from './LevelXPScreen.module.css';

export function LevelXPScreen() {
  const navigate = useNavigate();
  const showSkills = useDemoSkills();
  const { level, xp, rank } = readProgression();
  const next = xpForLevel(level);
  const skills = [...MECHANICAL_SKILLS].sort((a,b) => a.level-b.level);
  return <section className={s.page}>
    <button onClick={() => navigate(-1)}><ArrowLeft size={18}/>Back</button>
    <h1>Level &amp; XP</h1>
    <OrnateCard>
      <div className={s.level}>
        <span>{RANK_TITLES[rank]} · Rank {rank}</span>
        <strong>Level {level}</strong>
        <progress value={xp} max={next} aria-label="Experience toward the next level"/>
        <div><b>{xp} / {next} XP</b><span>{Math.max(0,next-xp)} XP to go</span></div>
      </div>
    </OrnateCard>
    <Link to="/profile">Profile <ChevronRight size={17}/></Link>
    {showSkills && <h2>Skill milestones</h2>}
    {showSkills && skills.map(skill => <Link to={`/skills/${skill.id}`} key={skill.id} className={s.skill}>
      <b>Lv. {skill.level}</b>
      <span>{skill.name}<small>{describePerks(gatePerks[skill.id])} in gates · {skill.effect}</small></span>
      {skill.level <= level ? <CircleCheck aria-label="Unlocked" color="var(--mint)" size={18}/> : <LockKeyhole aria-label="Locked" size={18}/>}
    </Link>)}
  </section>;
}
