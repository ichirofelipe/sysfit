import { useNavigate } from 'react-router-dom';
import { ScanLine } from 'lucide-react';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import s from '../arena/Arena.module.css';
import a from '../arena/Assessment.module.css';

export function CalibrationIntroScreen(){
  const navigate=useNavigate();
  const assign=useOnboardingStore(s=>s.setAssessmentResult);
  return <main className={a.page} style={{padding:'max(24px,env(safe-area-inset-top)) 16px 80px'}}>
    <section className={a.hero}><ScanLine/><h1>Your hunter starts at E</h1>
      <p>Complete setup first. Choose a test in Assessment when you’re ready.</p></section>
    <section className={s.card}><span className={s.label}>Hunter Assessment</span>
      <h2>Earn your first exam</h2>
      <p>Measure push-ups, squats, your longest plank and shadow boxing reactions. You can practice privately before you start.</p>
      <p>Take the tests in any order. Official results can raise or lower your ratings. You can earn Gold and explore Dungeon Gates while your ratings are provisional.</p>
      <button className={s.action} onClick={()=>{
        assign({stats:{strength:0,speed:0,stamina:0,discipline:0},bodyProfile:'light',assignedRank:'E',recoveryEstimate:50});
        navigate('/onboarding/rank');
      }}>Continue to hunter setup</button>
    </section>
  </main>;
}
