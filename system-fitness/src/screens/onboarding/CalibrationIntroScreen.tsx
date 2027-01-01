import { useNavigate } from 'react-router-dom';
import { RankSigil } from '../../components';
import { starterProgressionStats } from '../../lib/starterStats';
import { useHunterStart } from './useHunterStart';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import s from '../arena/Arena.module.css';
import a from '../arena/Assessment.module.css';

export function CalibrationIntroScreen(){
  const navigate=useNavigate();
  const {rank,rating,gold}=useHunterStart();
  const assign=useOnboardingStore(s=>s.setAssessmentResult);
  return <main className={a.page} style={{padding:'max(24px,env(safe-area-inset-top)) 16px 80px'}}>
    <section className={a.hero}>
      <div className={a.intro}>
        <h1 style={{textWrap:'balance'}}>Your hunter starts at Rank {rank}</h1>
        <p>All five stats start at {rating}. {gold>0 ? `Your beta account includes ${gold.toLocaleString('en-US')} Gold.` : 'You can play Dungeon Gates or try a daily trial right away.'}</p>
      </div>
      <RankSigil rank={rank} size={84} animated={false}/>
    </section>
    <section className={s.card}><span className={s.label}>Hunter Assessment</span>
      <h2>Unlock your next rank exam</h2>
      <p>Take the five assessments in any order. Each result replaces one starting stat and can raise or lower it.</p>
      <p>Meet all five stat targets and complete the required trials to unlock your exam.</p>
      <button className={s.action} onClick={()=>{
        assign({stats:starterProgressionStats(rating),bodyProfile:'light',assignedRank:rank,recoveryEstimate:50});
        navigate('/onboarding/rank');
      }}>Continue to hunter setup</button>
    </section>
  </main>;
}
