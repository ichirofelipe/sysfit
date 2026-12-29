import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { readActiveRestrictions } from '../../services/sessionPersistence';
import { setMovementLimit } from '../../services/supabaseFatigue';
import type { InjuryArea } from '../../domain/types';
import s from '../arena/Arena.module.css';

const areas: [InjuryArea,string,string][]=[
  ['upper-body','Upper body','Presses, rows, push-ups and planks'],
  ['lower-body','Lower body','Squats, lunges, jumps and running'],
  ['core-back','Core and back','Planks, crunches, twists and deadlifts'],
  ['general-fatigue','General fatigue','High-impact jumps and intense intervals'],
];

export function InjuryModeScreen(){
  const id=useAuthStore(state=>state.currentUser?.id);
  const [active,setActive]=useState(readActiveRestrictions);
  const [busy,setBusy]=useState<InjuryArea>();
  const [status,setStatus]=useState('');
  const [failed,setFailed]=useState(false);
  async function update(area:InjuryArea,title:string,enabled:boolean){
    if(!id || busy)return;
    setBusy(area);setStatus('');setFailed(false);
    try{
      await setMovementLimit(id,area,enabled);
      setActive(readActiveRestrictions());
      setStatus(title+(enabled?' restriction added.':' restriction removed.'));
    }catch{
      setFailed(true);
      setStatus('Couldn’t confirm the change. Check your connection and try again.');
    }finally{setBusy(undefined);}
  }

  return <div className={s.stack}>
    <div className={s.head}><Link className={s.back} to="/missions"><ChevronLeft/>Training</Link>
      <span className={s.tag}><ShieldCheck size={16}/>{active.length} active</span></div>
    <h1>Movement restrictions</h1>
    <section className={s.card}>
      <p>Training filters matching exercises. Arena pauses trials and practice drills that require those movements. Other activities remain available.</p>
      <small>Restrictions expire after 14 days. You can remove them here.</small>
      {areas.map(([area,title,desc])=>{
        const limit=active.find(r=>r.area===area);
        const expires=limit && new Date(Date.parse(limit.reportedAt)+14*86400000).toLocaleDateString('en-US',{month:'short',day:'numeric'});
        return <div className={s.row} key={area}>
          <span style={{flex:1}}>{title}<small>{desc}</small>
            {limit && <strong>Active until {expires}</strong>}</span>
          <button className={limit?s.secondary:s.action} disabled={!!busy} onClick={()=>void update(area,title,!limit)}
            aria-label={(limit?'Remove ':'Add ')+title+' restriction'}>{busy===area?'Saving…':limit?'Remove':'Add'}</button>
        </div>;
      })}
      {status && <p role={failed?'alert':'status'}>{status}</p>}
    </section>
    <Link className={s.secondary} to="/arena?mode=practice">Practice grounds</Link>
  </div>;
}
