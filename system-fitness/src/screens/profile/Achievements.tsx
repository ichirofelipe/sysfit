import { useSearchParams } from 'react-router-dom';
import { Subpage } from '../../components/Hub/Hub';
import { readProgression } from '../../services/sessionPersistence';
import { useRecord } from '../arena/useRecord';
import { TrophyCase } from '../store/TrophyCase';
import { HunterPath } from './HunterPath';
import a from '../arena/Arena.module.css';
import styles from './ProfileScreen.module.css';

export function Achievements() {
  const {record,error,reload}=useRecord();
  const [params]=useSearchParams();
  const trophiesFirst=params.get('view')==='trophies';
  const stats=record?.stats;
  const trophyCase=stats?.collection && <TrophyCase key={stats.collection.pins.join()} collection={stats.collection} reload={reload}/>;
  const promotions=stats?.promotions??[];
  const {streakDays}=readProgression();
  return <Subpage title="Achievements" back="/profile">
    {trophiesFirst && trophyCase}
    <HunterPath mode="journey"/>
    {error?<button className={a.secondary} onClick={reload}>{error} Retry</button>:
      !record?<small role="status">Loading achievements…</small>:null}
    {stats && <section className={a.card}>
      <h2>Milestones</h2>
      <div className={styles.medals}>{['First promotion','Weekly challenger','Ten clears','7-day streak'].map((label,i)=>{
        const amount=[promotions.length,stats?.weekly??0,stats?.clears??0,streakDays][i];
        const target=[1,1,10,7][i];
        return <div key={label} data-earned={amount>=target}><img src={'/arena/icon-'+i+'.webp'} width="62" alt=""/>
          <b>{label}</b><small>{amount>=target?'Earned':amount+' / '+target}</small></div>;
      })}</div>
      {stats && (stats.raidWins>0 || stats.medals.length>0) && <div className={a.rows}>
        {stats.raidWins>0 && <div className={a.row}><img src="/arena/icon-7.webp" width="42" alt=""/>Boss victories<b>{stats.raidWins}</b></div>}
        {stats.medals.map(month=><div className={a.row} key={month}><img src="/arena/icon-11.webp" width="42" alt=""/>Season crest<b>{month}</b></div>)}
      </div>}
    </section>}
    {!trophiesFirst && trophyCase}
  </Subpage>;
}
