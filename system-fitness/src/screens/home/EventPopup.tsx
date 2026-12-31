import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Check, ChevronRight, Coins, Zap } from 'lucide-react';
import { Popup } from '../../components/Popup/Popup';
import { weeklyTheme, getTrial, MOVES, TRIAL_COINS } from '../../lib/trials';
import { getLocalMissionDayKey, getLocalMissionWeekKey, readProgression } from '../../services/sessionPersistence';
import { useRecord } from '../arena/useRecord';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';
import styles from './EventPopup.module.css';

type FeedEvent = { id:string; title:string; type:string; body:string };

function ChallengeLinks() {
  const { record } = useRecord();
  const today = getLocalMissionDayKey();
  const week = getLocalMissionWeekKey();
  const { rank } = readProgression();

  return (
    <div className={styles.choices}>
      {(['daily','weekly'] as const).map(mode => {
        const daily = mode === 'daily';
        const trial = getTrial(rank, mode, today)!;
        const cleared = record?.runs.some(run =>
          run.mode === mode && run.period === (daily ? today : week) && run.passed
        );

        const Icon = daily ? Zap : CalendarDays;
        return (
          <Link className={styles.choice} key={mode} to={'/arena?mode=' + mode}>
            <span className={styles.icon}><Icon size={21} aria-hidden /></span>
            <span>
              <strong>{daily ? 'Daily trial' : 'Weekly trial'}</strong>
              <small>{daily
                ? trial.movements.map(move=>MOVES[move].name).join(' · ')
                : weeklyTheme(today).name + ' · Weekly relic'}</small>
            </span>
            {cleared
              ? <span className={styles.done}><Check size={15} aria-hidden />Cleared</span>
              : <span className={styles.coins}><Coins size={15} aria-hidden />+{TRIAL_COINS[mode]}<span> Gold</span></span>}
            <ChevronRight size={17} aria-hidden />
          </Link>
        );
      })}
    </div>
  );
}

export function EventPopup({ event, onClose }: {event:FeedEvent;onClose:()=>void}) {
  const arena = event.id === 'ev-static';
  const returning=event.id==='ev-return';
  const assessment = event.id === 'ev-recal';
  return (
    <Popup title={event.title} eyebrow={event.type} artwork={arena ? '/arena-portal.webp' : undefined} onClose={onClose}>
      <p className={styles.description}>{event.body}</p>
      {arena ? <ChallengeLinks /> :
        !legacyTrainingEnabled && !assessment ?
        <Link className={styles.action} to={returning?'/fatigue':'/arena'}>
          {returning?'Review recovery':'Open Arena'} <ArrowRight size={18}/>
        </Link> :
        <Link className={styles.action} to={assessment ? '/recalibration' : returning ? '/fatigue/return' : '/missions'}>
          {assessment ? 'Review assessment' : returning ? 'Preview return workout' : 'View training plan'} <ArrowRight size={18} />
        </Link>}
    </Popup>
  );
}
