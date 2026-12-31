import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {Camera,CheckCircle2,ChevronRight} from 'lucide-react';
import {getSupabaseBrowserClient} from '../../lib/supabase';
import {useAuthStore} from '../../stores/useAuthStore';
import {useMissionDay} from '../../services/useMissionDay';
import {syncSupabasePlayerCompatibilityState} from '../../services/supabasePlayerState';
import {MOVES,type Move} from '../../lib/trials';
import {benchmarkLink} from '../../lib/examProgress';
import {legacyTrainingEnabled} from '../../lib/legacyTraining';
import {MovementCard,MovementLink} from '../arena/MovementCard';
import s from '../arena/Arena.module.css';

const chapters:Record<string,[string,string,string,number]>={
  awaken:['Awakening','Finish your assessment','/recalibration?from=profile',0],
  first:['First steps','Finish one complete workout','/missions',1],
  promote:['Recognition','Pass a rank exam','/arena?mode=rank',2],
  team:['Recruitment','Join a clan','/social/clans',4],
  trials:['Challenger','Clear daily trials on three days','/arena?mode=daily',5],
  duel:['Rivalry','Score at least one point in a finished duel','/arena?mode=duel',6],
  ascend:['Ascension','Pass Rank C or higher','/arena?mode=rank',7],
};
const crests=['Dawn','Eclipse','Starfall'];
type Step={id:string;count:number;goal:number;claimed:boolean;tokens:number;gold:number;iron:number};
type Path={season:string;points:number;tasks:Step[];collection:string[]};
type Metric={baseline:number;latest:number;best:number;month_best:number|null;previous_best:number|null;checks:number};
type Records=Partial<Record<Move,Metric>>;
type Mode='preview'|'journey'|'season'|'hall'|'performance';

export function HunterPath({mode}:{mode:Mode}){
  const owner=useAuthStore(state=>state.currentUser?.id);
  const day=useMissionDay();
  return owner?<PathPanel key={owner+day+mode} owner={owner} mode={mode}/>:null;
}

function PathPanel({owner,mode}:{owner:string;mode:Mode}){
  const [path,setPath]=useState<Path>();
  const [records,setRecords]=useState<Records>();
  const [failure,setFailure]=useState('');
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    const rpc=mode==='performance'?'performance_record':'hunter_path';
    async function load(){
      try{
        const {data,error}=await getSupabaseBrowserClient().rpc(rpc,mode==='performance'?{}:{claim_key:null});
        if(!data||error)throw new Error();
        if(live){
          if(mode==='performance')setRecords(data);
          else if(Array.isArray(data.tasks))setPath(data);
          else throw new Error();
        }
      }catch{if(live)setFailure('Progress unavailable.');}
    }
    void load();
    return ()=>{live=false;};
  },[mode,retry]);

  async function claim(step:Step){
    if(busy || useAuthStore.getState().currentUser?.id!==owner)return;
    setBusy(true);
    try{
      const {data,error}=await getSupabaseBrowserClient().rpc('hunter_path',{claim_key:step.id});
      if(error||!data?.tasks)throw new Error();
      if(useAuthStore.getState().currentUser?.id!==owner)return;
      setPath(data);
      await syncSupabasePlayerCompatibilityState(owner).catch(()=>setFailure('Reward saved. Refresh to check your balance.'));
    }catch{setFailure('Check your connection and refresh to confirm the reward.');}
    finally{setBusy(false);}
  }

  if(mode==='preview'){
    const ready=path?.tasks.filter(t=>chapters[t.id] && !t.claimed && t.count>=t.goal).length;
    return ready?<strong>{ready} {ready===1?'reward':'rewards'} ready</strong>:null;
  }
  if(failure)return <button type="button" className={s.secondary} onClick={()=>{setFailure('');setRetry(n=>n+1);}}>{failure} Retry</button>;
  if(records)return <MovementCard title="Personal records" meta={<><Camera aria-hidden/>Benchmarks</>}
    note="Trial results are tracked separately.">
    {(['push','squat','plank'] as Move[]).map(move=>{
      const r=records[move], delta=r?r.latest-r.baseline:0;
      return <MovementLink move={move} key={move} to={benchmarkLink(move)}
        value={r?'Best '+r.best+' '+MOVES[move].unit:'Set record'}>
        {r && r.checks>1 && <small>First {r.baseline} → latest {r.latest} ({delta>0?'+':''}{delta})</small>}
        {r && <small>{r.checks} {r.checks===1?'check':'checks'}
          {r.checks>1 && (r.previous_best!=null || r.month_best!=null) &&
            <span title="Best last month → this month"> · Monthly best {r.previous_best??'—'} → {r.month_best??'—'}</span>}
        </small>}
      </MovementLink>;
    })}
  </MovementCard>;
  if(!path)return <small role="status">Checking progress…</small>;
  const steps=path.tasks.filter(t=>mode==='journey'?!!chapters[t.id]:t.id.startsWith(mode+'-'))
    .filter(t=>legacyTrainingEnabled || (t.id!=='first' && mode!=='hall') || t.claimed || t.count>=t.goal);
  if(!steps.length)return null;
  const done=steps.filter(t=>t.claimed).length;
  const first=steps.find(t=>!t.claimed && t.count>=t.goal)??steps.find(t=>!t.claimed);
  function row(t:Step){
    const tier=Number(t.id.slice(-1))-1;
    const [name,goal,to,icon]=chapters[t.id]??(mode==='hall'?['Rally chest','Train with your clan','/missions',4]:
      [crests[tier]+' crest','Earn '+t.goal+' Season Pass points','/arena?mode=daily',9+tier]);
    const prize=[t.gold && t.gold+' Gold',t.tokens && t.tokens+' Tokens',t.iron && t.iron+' Iron'].filter(Boolean).join(' · ');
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
    <div className={s.head}><span className={s.label}>{mode==='journey'?'Hunter journey':'Season · '+path.season}</span>
      <span className={s.tag}>{done} / {steps.length} collected</span></div>
    <div className={s.meter}><div style={{width:100*done/steps.length+'%'}}/></div>
    {mode==='journey'?<>
      {first?row(first):<strong>All chapters complete</strong>}
      <details className={s.fold}><summary>All chapters</summary><div className={s.stack}>{steps.filter(t=>t!==first).map(row)}</div></details>
    </>:<>
      <h2>{path.points} Season Pass points</h2>
      <small>Collect this month’s crests before the first of next month, 00:00 UTC+8. Collected crests are permanent. Your latest season’s highest crest appears on your shared hunter card.</small>
      {steps.map(row)}
    </>}
    {path.collection.length>0 && <details className={s.fold}><summary>Season collection · {path.collection.length}</summary>
      {path.collection.map(id=><div key={id} className={s.row}><img src={'/arena/icon-'+(Number(id.slice(-1))+8)+'.webp'} alt="" width="36"/>{id.slice(7,14)} · {crests[Number(id.slice(-1))-1]}</div>)}
    </details>}
  </section>;
}
