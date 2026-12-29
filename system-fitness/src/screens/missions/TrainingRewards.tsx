import {useState} from 'react';
import {Link} from 'react-router-dom';
import {boons,recommendation,type useAssessment} from '../../services/hunterAssessment';
import {SESSION_ARCHETYPES} from '../../lib/sessionFocus';
import s from '../arena/Arena.module.css';

export function TrainingRewards({assessment,canSuggest}:{assessment:ReturnType<typeof useAssessment>;canSuggest:boolean}){
  const {data,error,request}=assessment;
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  if(!data)return error?<small>Training rewards unavailable · Check the server update.</small>:null;
  const {reward,buff,mastery}=data;
  const focus=recommendation(data);
  async function claim(choice:string){
    if(busy)return;
    setBusy(true);setNotice('');
    try{await request('claim',{run:reward?.run,choice});}
    catch(e){setNotice((e as Error).message);await request().catch(()=>{});}
    finally{setBusy(false);}
  }
  return <section className={s.card}>
    <div className={s.head}><span className={s.label}>Daily training reward</span><strong>{reward?'Earned · 1/1':'Available · 1/1'}</strong></div>
    {reward && !reward.choice?<><h2>Choose your bonus</h2>
      <small>Choose before midnight UTC+8. A new buff replaces the active one. Three new Dungeon entries or 24 hours, whichever comes first.</small>
      <button className={s.action} disabled={busy} onClick={()=>claim('buff')}>{boons[reward.kind]}</button>
      <button className={s.secondary} disabled={busy} onClick={()=>claim('gold')}>Take 10 Gold instead</button>
    </>:reward?<small>{reward.choice==='gold'?'+10 Gold · ':''}Extra sessions are recorded without more training rewards. Resets at midnight UTC+8.</small>:
      <small>Finish a mission or a custom workout with at least four main sets. Choose a Dungeon buff or 10 extra Gold. Further workouts count as activity only.</small>}
    {(notice||error) && <p role="alert">{notice||error}</p>}
    {buff && <Link className={s.secondary} to="/arena/dungeon">{boons[buff.kind]} · {buff.remaining} entries left</Link>}
    {focus && canSuggest && <p>Next exam · {focus.gap} more {focus.key} points. Try {SESSION_ARCHETYPES.find(a=>a.id===focus.kind)?.label.toLowerCase()} on your next training day. Reassess to update your score.</p>}
    <details><summary>Workout buffs and mastery</summary>
      <p>Earn one mastery day per rewarded workout. Unlock a title at 5, 15, 30, 60, 100, 180 and 365 days in that category.</p>
      {SESSION_ARCHETYPES.map(({id,label})=><div key={id}><div className={s.row}>{label}<b>{mastery[id]??0} days</b></div><small>{boons[id]}</small></div>)}
      <Link className={s.secondary} to="/profile/title-modifiers">Equip mastery titles</Link>
    </details>
    <Link className={s.back} to="/recalibration">Hunter Assessment · {data.history.length?'View results':'Set your stats'}</Link>
  </section>;
}
