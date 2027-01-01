import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {CheckCircle2,ChevronRight} from 'lucide-react';
import {useAuthStore} from '../../stores/useAuthStore';
import {useMissionDay} from '../../services/useMissionDay';
import {syncSupabasePlayerCompatibilityState} from '../../services/supabasePlayerState';
import {legacyTrainingEnabled} from '../../lib/legacyTraining';
import {achievements,ready,requestPath,type Step,type Path} from './achievementData';
import s from '../arena/Arena.module.css';

const crests=['Dawn','Eclipse','Starfall'];
type Mode='preview'|'season'|'hall';

export function HunterPath({mode}:{mode:Mode}){
  const owner=useAuthStore(state=>state.currentUser?.id);
  const day=useMissionDay();
  return owner?<PathPanel key={owner+day+mode} owner={owner} mode={mode}/>:null;
}

function PathPanel({owner,mode}:{owner:string;mode:Mode}){
  const [path,setPath]=useState<Path>();
  const [failure,setFailure]=useState('');
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    async function load(){
      try{
        const data=await requestPath(owner);
        if(live)setPath(data);
      }catch{if(live)setFailure('Progress unavailable.');}
    }
    void load();
    return ()=>{live=false;};
  },[owner,retry]);

  async function claim(step:Step){
    if(busy || useAuthStore.getState().currentUser?.id!==owner)return;
    setBusy(true);
    try{
      const data=await requestPath(owner,step.id);
      setPath(data);
      await syncSupabasePlayerCompatibilityState(owner).catch(()=>setFailure('Reward saved. Refresh to check your balance.'));
    }catch{setFailure('Check your connection and refresh to confirm the reward.');}
    finally{setBusy(false);}
  }

  if(mode==='preview'){
    const count=path && achievements(path).filter(ready).length;
    return count?<strong>{count} {count===1?'reward':'rewards'} ready</strong>:null;
  }
  if(failure)return <button type="button" className={s.secondary} onClick={()=>{setFailure('');setRetry(n=>n+1);}}>{failure} Retry</button>;
  if(!path)return <small role="status">Checking progress…</small>;
  const steps=path.tasks.filter(t=>t.id.startsWith(mode+'-'))
    .filter(t=>legacyTrainingEnabled || mode!=='hall' || t.claimed || t.count>=t.goal);
  if(!steps.length)return null;
  const done=steps.filter(t=>t.claimed).length;
  function row(t:Step){
    const tier=Number(t.id.slice(-1))-1;
    const [name,goal,to,icon]=mode==='hall'?['Rally chest','Train with your clan','/missions',4] as const:
      [crests[tier]+' crest','Earn '+t.goal+' Season Pass points','/arena?mode=daily',9+tier] as const;
    const prize=[t.gold && t.gold+' Gold',t.iron && t.iron+' Iron'].filter(Boolean).join(' · ');
    return <div key={t.id} className={s.rows}>
      <div className={s.row}><img width="42" height="42" src={'/arena/icon-'+icon+'.webp'} alt=""/>
        <span>{name}<small>{goal}</small><small>{prize||'Journey badge'}</small></span>
        <b>{t.claimed?<CheckCircle2 aria-label="Collected"/>:t.count+' / '+t.goal}</b>
      </div>
      {!t.claimed && (t.count>=t.goal?<button className={s.action} disabled={busy} onClick={()=>claim(t)}>Collect {name}</button>:
        <Link className={s.secondary} to={to}>{goal}<ChevronRight size={15}/></Link>)}
    </div>;
  }
  if(mode==='hall')return steps.map(row);
  return <section className={s.card+' '+s.accent}>
    <div className={s.head}><span className={s.label}>Season · {path.season}</span>
      <span className={s.tag}>{done} / {steps.length} collected</span></div>
    <div className={s.meter}><div style={{width:100*done/steps.length+'%'}}/></div>
    <h2>{path.points} Season Pass points</h2>
    <small>Collect this month’s crests before the first of next month, 00:00 UTC+8. Collected crests are permanent. Your latest season’s highest crest appears on your shared hunter card.</small>
    {steps.map(row)}
    {path.collection.length>0 && <details className={s.fold}><summary>Season collection · {path.collection.length}</summary>
      {path.collection.map(id=><div key={id} className={s.row}><img src={'/arena/icon-'+(Number(id.slice(-1))+8)+'.webp'} alt="" width="36"/>{id.slice(7,14)} · {crests[Number(id.slice(-1))-1]}</div>)}
    </details>}
  </section>;
}
