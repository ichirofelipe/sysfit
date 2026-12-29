import { useNavigate } from 'react-router-dom';
import { ScanLine } from 'lucide-react';
import { STARTER_RATING, starterProgressionStats } from '../../lib/starterStats';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import s from '../arena/Arena.module.css';
import a from '../arena/Assessment.module.css';

export function CalibrationIntroScreen(){
  const navigate=useNavigate();
  const assign=useOnboardingStore(s=>s.setAssessmentResult);
  return <main className={a.page} style={{padding:'max(24px,env(safe-area-inset-top)) 16px 80px'}}>
    <section className={a.hero}><ScanLine/><h1>Your hunter starts at E</h1>
      <p>All five stats start at {STARTER_RATING}. You can play Dungeon Gates or try a daily trial right away.</p></section>
    <section className={s.card}><span className={s.label}>Hunter Assessment</span>
      <h2>Earn your first exam</h2>
      <p>Measure push-ups, squats, your longest plank and shadow boxing reactions. You can practice privately before you start.</p>
      <p>Take the tests in any order. Each result replaces one starter stat and can raise or lower it. Meet all five targets to unlock your rank exam.</p>
      <button className={s.action} onClick={()=>{
        assign({stats:starterProgressionStats(),bodyProfile:'light',assignedRank:'E',recoveryEstimate:50});
        navigate('/onboarding/rank');
      }}>Continue to hunter setup</button>
    </section>
  </main>;
}
