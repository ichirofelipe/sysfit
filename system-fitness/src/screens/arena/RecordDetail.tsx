import {Trophy} from 'lucide-react';
import {Link} from 'react-router-dom';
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
  const duration=index===3 && latest.rules!==2?30:check.seconds;
  const draft=check.name+' test · '+(index===1?'Shadow boxing':MOVES[check.move].name+' · '+duration+'s')+'\n'+
    'My result was '+record.recent[0].raw+' '+units[index]+'. My personal best is '+record.best+'. Can you beat it?';
  return <div className={a.record}>
    <div className={s.head}><span className={s.label}>Current {checks[index].name}</span>
      <b>{record.recent[0].rating} / 100 {delta!=null && delta!==0 && <em data-down={delta<0}>{delta>0?'+':''}{delta}</em>}</b>
    </div>
    {latest.rules===1 && <small>Your next {check.name} test sets a fresh rating under the new scoring rules.</small>}
    <div className={s.row}><Trophy size={17}/>Personal best{index===3?' · '+duration+'s':''}<b>{record.best} {units[index]}</b></div>
    {record.previousBest!=null && <div className={s.row}>Previous best · 30s<b>{record.previousBest} reps</b></div>}
    <div className={s.row}>Latest result<b>{record.recent[0].raw} {units[index]}</b></div>
    {record.recent.length>1 && <div className={a.trend} role="img" aria-label="Rating history, oldest to newest">
      {record.recent.slice().reverse().map(r=><i key={r.at} style={{height:Math.max(3,r.rating)+'%'}}/>)}
    </div>}
    <details><summary>Recent results · {record.count} total</summary>
      {record.recent.map(r=><div className={s.row} key={r.at}>
        <small>{new Date(r.at).toLocaleDateString()}</small><b>{r.raw} {units[index]}{index===3?' · '+(r.rules===2?45:30)+'s':''}</b><span>{r.rating}/100</span>
      </div>)}
    </details>
    <Link to="/feed" state={{draft}} className={s.secondary}>Draft a community challenge</Link>
  </div>;
}
