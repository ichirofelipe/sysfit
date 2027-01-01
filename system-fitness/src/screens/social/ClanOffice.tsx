import {useEffect,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import type {ClanProfile} from '../../domain/types';
import {useAuthStore} from '../../stores/useAuthStore';
import {getSupabaseBrowserClient} from '../../lib/supabase';
import {HunterPath} from '../profile/HunterPath';
import {halls,hallArt} from '../../services/hunterRooms';
import {AudioLines} from 'lucide-react';
import a from '../arena/Arena.module.css';

const thresholds=[0,10,30,60];
type Office={style:number;lifetime:number;pending:string|null;vicePresident:string|null; requests:{id:string;name:string;rank:string}[];days:number;hunters:number;mine:number};
async function office(team:string,action:string,target?:string,confirm?:string){
  const {data,error}=await getSupabaseBrowserClient().rpc('clan_office',{payload:{team,action,target,confirm,style:action==='decorate'?Number(confirm):undefined}});
  if(error)throw new Error(error.message);
  return data as Office;
}

export function ClanOffice({clan,publicView=false,refresh}:{clan:ClanProfile;publicView?:boolean;refresh?:()=>void}){
  const id=useAuthStore(s=>s.currentUser?.id);
  const navigate=useNavigate();
  const leader=!!id && clan.leaderId===id;
  const member=clan.topMembers.some(m=>m.userId===id);
  const [data,setData]=useState<Office>();
  const [failure,setFailure]=useState('');
  const [reload,setReload]=useState(0);
  const [busy,setBusy]=useState(false);
  const [target,setTarget]=useState('');
  const [vpCandidate,setVpCandidate]=useState('');
  const [tag,setTag]=useState('');
  const [confirm,setConfirm]=useState('');
  useEffect(()=>{
    let live=true;
    office(clan.id,'view').then(d=>{if(live)setData(d);},()=>{if(live)setFailure('Could not load clan tools.');});
    return ()=>{live=false;};
  },[clan.id,reload]);
  async function act(action:string,hunter?:string,style?:number){
    setBusy(true);setFailure('');
    try{
      const next=await office(clan.id,action,hunter,style===undefined?tag:String(style));
      if(action==='leave'||action==='disband'){navigate('/social/clans',{replace:true});return;}
      if(next)setData(next);
      if(['approve','transfer','appointVP','dismissVP'].includes(action))refresh?.();
      setVpCandidate('');
      setConfirm('');setTarget('');
    }catch(e){setFailure(e instanceof Error?e.message:'Clan action failed. Please retry.');}
    finally{setBusy(false);}
  }
  if(publicView && member)return <Link className={a.action} to="/social/my-clan">Open headquarters</Link>;
  const others=clan.topMembers.filter(m=>m.userId && m.userId!==id);
  const vp=data?.vicePresident && clan.topMembers.find(m=>m.userId===data.vicePresident);
  return <section className={a.card}>
    <span className={a.label}>{publicView?'Recruitment':'Clan headquarters'}</span>
    {!publicView && <button type="button" disabled={busy} className={a.back} onClick={()=>{setFailure('');setReload(n=>n+1);}}>Refresh headquarters</button>}
    {failure && <p role="alert">{failure} <button className={a.back} onClick={()=>{setFailure('');setReload(n=>n+1);}}>Refresh</button></p>}
    {!data && !failure && <p role="status">Loading membership…</p>}
    {data && (publicView ? data.pending ? <>
      <p>Application pending · {data.pending===clan.id?clan.name:<Link to={'/social/clan/'+data.pending}>View your application</Link>}</p>
      {data.pending===clan.id && <button className={a.secondary} disabled={busy} onClick={()=>act('withdraw')}>Withdraw request</button>}
    </>:<button className={a.action} disabled={busy || !clan.leaderId} onClick={()=>act('apply')}>{clan.leaderId?'Request to join':'Recruitment paused'}</button> : <>
      <div className={a.card} style={{backgroundImage:'linear-gradient(90deg,#091329ee,#10173188),url('+hallArt(data.style)+')',backgroundSize:'cover'}}>
        <span className={a.label}>Shared hall · {data.lifetime} training days</span>
        <h2>{halls[data.style]}</h2>
        <small>Permanent styles unlock at 10, 30 and 60 combined training days.</small>
        <Link className={a.action} to="/rooms/clan"><AudioLines/>Enter clan room</Link>
      </div>
      {leader && <details>
        <summary>Vice president · {vp?vp.name:'Unassigned'}</summary>
        <div className={a.rows}>
          <p>The VP has a reserved seat in the clan room. Room moderation is assigned separately.</p>
          {data.vicePresident?<button className={a.secondary} disabled={busy}
            onClick={()=>act('dismissVP',data.vicePresident!)}>Remove VP role</button>:
            others.length?<><select aria-label="Vice president" className={a.secondary} value={vpCandidate}
              disabled={busy} onChange={e=>setVpCandidate(e.target.value)}>
              <option value="">Select a member</option>
              {others.map(m=><option key={m.userId} value={m.userId}>{m.name} · {m.userId?.slice(0,6)}</option>)}
            </select>
            <button className={a.action} disabled={!vpCandidate || busy}
              onClick={()=>act('appointVP',vpCandidate)}>Appoint vice president</button></>:
            <small>Invite a member to appoint a vice president.</small>}
        </div>
      </details>}
      {leader && <div className={a.choices}>{halls.map((name,i)=><button key={name} disabled={busy || thresholds[i]>data.lifetime}
        aria-pressed={data.style===i} onClick={()=>act('decorate',undefined,i)}>{name}{thresholds[i]>data.lifetime?' · '+thresholds[i]:''}</button>)}</div>}
      <h2>Weekly rally</h2>
      <div className={a.head}><b>{data.days} / 6 training days</b><span>{data.hunters} hunters</span></div>
      <div className={a.meter}><div style={{width:Math.min(100,data.days/6*100)+'%'}}/></div>
      <p>Rank C and above contribute once a day by finishing a workout. Reach six days with at least two hunters by Monday, 00:00 UTC+8. Contributors earn 3 Iron Fragments. Your days · {data.mine}</p>
      <HunterPath key={reload} mode="hall"/>
      <Link to="/arena?mode=raid" className={a.secondary}>Fight the weekly boss</Link>
      {leader && <>
        <h2>Applications · {data.requests.length}</h2>
        {data.requests.map(r=><div className={a.head} key={r.id}>
          <span>{r.name} · {r.rank}</span>
          <button disabled={busy} className={a.secondary} onClick={()=>act('approve',r.id)}>Approve</button>
          <button disabled={busy} className={a.back} onClick={()=>act('decline',r.id)}>Decline</button>
        </div>)}
        {others.length>0 && <label>New president
          <select className={a.secondary} value={target} onChange={e=>{setTarget(e.target.value);setConfirm('');}}>
            <option value="">Select member</option>
            {others.map(m=><option key={m.userId} value={m.userId}>{m.name} · {m.userId?.slice(0,6)}</option>)}
          </select>
        </label>}
      </>}
      {!confirm ? <button className={a.secondary} disabled={busy || (leader && !!others.length && !target)}
        onClick={()=>setConfirm(!leader?'leave':others.length?'transfer':'disband')}>
        {!leader?'Leave clan':others.length?'Transfer leadership':'Disband clan'}</button> : <>
        {confirm==='disband'?<label>Permanently remove this clan, its chat and war records. No Gold refund. Type {clan.tag} to confirm.
          <input className={a.secondary} value={tag} onChange={e=>setTag(e.target.value)}/></label>:
          <p>{confirm==='transfer'?'Give the selected member leadership? You will stay as a member.':'Leave this clan and lose access to its chat and raids?'}</p>}
        <button className={a.action} disabled={busy || (confirm==='disband' && tag!==clan.tag)} onClick={()=>act(confirm,target||undefined)}>Confirm {confirm}</button>
        <button className={a.back} disabled={busy} onClick={()=>{setConfirm('');setTag('');}}>Cancel</button>
      </>}
    </>)}
  </section>;
}
