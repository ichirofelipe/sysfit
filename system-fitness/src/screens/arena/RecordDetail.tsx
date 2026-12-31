import {Trophy} from 'lucide-react';
import {Link} from 'react-router-dom';
import {ratingPercent} from '../../lib/starterStats';
import {MOVES} from '../../lib/trials';
import {checks,ratingChange,type MeasurementRecord} from '../../services/hunterAssessment';
import a from './Assessment.module.css';
import s from './Arena.module.css';
import {units} from './measurementDisplay';
export function RecordDetail({record,index}:{record:MeasurementRecord;index:number}){
  const delta=ratingChange(record);
  const check=checks[index];
  if(record.legacy)return <div className={a.record}>
    <div className={s.row}>Previous Agility rating<b>{record.recent[0].rating} / 100</b></div>
    <small>Your first shadow boxing run starts a new personal best. Your previous rating stays until then.</small>
  </div>;
  const latest=record.recent[0];
  const run=index===3 && latest.rules===4;
  const duration=run?60:index===3 && (latest.rules??1)===1?30:check.seconds;
  const unit=run?'m':units[index];
  const draft=check.name+' test · '+(index===1?'Shadow boxing':(run?'Outdoor run':MOVES[check.move].name)+' · '+duration+'s')+'\n'+
    'My result was '+latest.raw+' '+unit+'. My personal best is '+record.best+' '+unit+'. Can you beat it?';
  return <div className={a.record}>
    <div className={s.head}><span className={s.label}>Current {checks[index].name}</span>
      <b>{latest.rating} / {latest.cap??100} {delta!=null && delta!==0 && <em data-down={delta<0}>{delta>0?'+':''}{delta}</em>}</b>
    </div>
    {(latest.rules===1 || latest.cap===100) && <small>Your next {check.name} test sets a fresh rating under the new scoring rules.</small>}
    <div className={s.row}><Trophy size={17}/>Personal best{index===3?' · '+duration+'s':''}<b>{record.best} {unit}</b></div>
    {run && record.squatBest!=null && <div className={s.row}>Squat best · 45s<b>{record.squatBest} reps</b></div>}
    {!run && record.runBest!=null && <div className={s.row}>Outdoor best · 60s<b>{record.runBest} m</b></div>}
    {record.previousBest!=null && <div className={s.row}>Previous best · 30s<b>{record.previousBest} reps</b></div>}
    <div className={s.row}>Latest result<b>{latest.raw} {unit}</b></div>
    {record.recent.length>1 && <div className={a.trend} role="img" aria-label="Rating history, oldest to newest">
      {record.recent.slice().reverse().map(r=><i key={r.at} style={{height:Math.max(3,ratingPercent(r.rating,r.cap??100))+'%'}}/>)}
    </div>}
    <details><summary>Recent results · {record.count} total</summary>
      {record.recent.map(r=><div className={s.row} key={r.at}>
        <small>{new Date(r.at).toLocaleDateString()}</small><b>{r.raw} {index!==3?units[index]:r.rules===4?'m · 60s':(r.rules??1)===1?'reps · 30s':'reps · 45s'}</b><span>{r.rating}/{r.cap??100}</span>
      </div>)}
    </details>
    <Link to="/feed" state={{draft}} className={s.secondary}>Draft a community challenge</Link>
  </div>;
}
