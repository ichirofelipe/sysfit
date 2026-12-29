import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Dumbbell, Trophy, Zap } from 'lucide-react';
import { Brand } from '../../components/Hub/Hub';
import s from './WelcomeScreen.module.css';

export function WelcomeScreen() {
  const [deviceOnly] = useState(() => {
    try { return sessionStorage.getItem('sysfit:local-logout') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { sessionStorage.removeItem('sysfit:local-logout'); } catch { /* storage unavailable */ }
  }, []);
  return <main data-hub="" className={s.screen}>
    <div className={s.poster}>
      <div className={s.art} />
      <div className={s.content}>
        <Brand />
        {deviceOnly && <p role="status">Signed out on this device. We couldn’t confirm sign-out with the server.</p>}
        <h1>This is where<br/><em>you level up.</em></h1>
        <p>Build your training plan, take on daily missions and climb the hunter ranks.</p>
        <div className={s.features}>
          <span><Dumbbell/>Train</span><span><Zap/>Earn XP</span><span><Trophy/>Rank up</span>
        </div>
        <Link className={s.start} to="/auth/signup">Begin your assessment <ArrowRight size={19}/></Link>
        <Link className={s.login} to="/auth/login">Already a hunter? <strong>Log in</strong></Link>
      </div>
    </div>
  </main>;
}
