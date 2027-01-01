import { getTrial, MOVES, weeklyTheme } from '../../lib/trials';
import { readProgression } from '../../services/sessionPersistence';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, RefreshCw } from 'lucide-react';
import { duel, rivals, type RivalHub, type Duel } from '../../services/arena';
import s from './Arena.module.css';

function FaceOff(){
  return <span aria-hidden="true" className={s.faceOff}><i>VS</i></span>;
}

export function DuelCard({current}:{current:boolean}){
  return <Link to="/arena?mode=duel" aria-current={current?'page':undefined} className={s.tile+' '+s.duelCard}>
    <FaceOff/>
    <span>Hunter duels<small>1 vs 1 · Seven days</small></span>
  </Link>;
}

export function Duels() {
  const [match,setMatch]=useState<Duel|null>(null);
  const [hub,setHub]=useState<RivalHub>();
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    let live=true;
    void rivals().then(data=>{if(live){setHub(data);setMatch(data.match);}},
      ()=>{if(live)setError('Duels unavailable. Check the connection and database version.');}
    ).finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[]);
  async function update(action:Parameters<typeof duel>[0]|'queue'|'leave'|'rematch',invite?:string) {
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      if(action==='create'||action==='cancel'||action==='join')setMatch(await duel(action,invite));
      const latest=await rivals(action==='queue'||action==='leave'||action==='rematch'?action:'list',invite);
      setHub(latest);setMatch(latest.match);
      setCode('');
    } catch(e) {
      setError(e instanceof Error?e.message:'Could not update duel.');
    } finally {setBusy(false);}
  }
  const starts=match?.state==='scheduled'?match.startsAt:null;
  const next=match?.state==='active' && match.sharedResets
    ? Math.min(Date.parse(match.until), Date.parse(match.nextReset))
    : match && match.state!=='finished'?Date.parse(starts??match.until):null;
  const until=match && new Date(match.until).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  useEffect(()=>{
    if(hub?.expires && !busy && !error){
      const timer=setTimeout(()=>void update('list'),20000);
      return ()=>clearTimeout(timer);
    }
    if(!next || busy || error)return;
    const timer=setTimeout(()=>{void update('list');},Math.max(1000,next-Date.now()+500));
    return ()=>clearTimeout(timer);
  },[next,hub?.expires,busy,error]);
  return <section className={s.trial+' '+s.duel} aria-label="Hunter duels">
    <header className={s.duelHero}>
      <FaceOff/>
      <span className={s.label}>1 vs 1 · Seven days</span>
      <h1>Hunter duels</h1>
    </header>
    <div className={s.card}>
    <div className={s.head}>
      {hub?<div className={s.rating}><img width="42" height="42" src="/arena/icon-10.webp" alt=""/>
        <div><span className={s.label}>Duel rating</span><h2>{hub.rating}</h2></div>
      </div>:busy?<small role="status">Checking duels…</small>:null}
      <button className={s.back} disabled={busy} onClick={()=>void update('list')}><RefreshCw size={16}/>{!hub && error?'Retry':'Refresh'}</button>
    </div>
    {hub?.expires && <>
      <strong role="status">{hub.rematch?'Waiting for your rival to accept':'Searching within PvP rank '+hub.tier}</strong>
      <small>Closes {new Date(hub.expires).toLocaleString()}. You can leave this page while waiting.</small>
      <button disabled={busy} className={s.secondary} onClick={()=>void update('leave')}>Cancel search</button>
    </>}
    {match?.state==='waiting' && <>
      <small>Share this single-use code privately. It expires {until}.</small>
      <input aria-label="Invite code" readOnly value={match.code} onFocus={e=>e.currentTarget.select()}/>
      <button className={s.action} onClick={async()=>{
        try {await navigator.clipboard.writeText(match.code);setCopied(true);}
        catch {setError('Select the code above and copy it manually.');}
      }}><Copy/>{copied?'Copied':'Copy invitation'}</button>
      <button className={s.secondary} disabled={busy} onClick={()=>void update('cancel',match.code)}>Cancel invitation</button>
    </>}
    {match && match.state!=='waiting' && <>
      <span className={s.label}>{hub?.ranked?'Ranked':'Private · Unrated'}</span>
      <h2>{match.state==='scheduled'?'Duel scheduled':match.state==='active'?'Duel in progress':match.mine===match.theirs?'Draw':match.mine>match.theirs?'Victory':'Defeat'}</h2>
      <div className={s.rows}>
        <div className={s.row}>You<b>{match.mine}</b></div>
        <div className={s.row}><span>{match.opponent}</span><b>{match.theirs}</b></div>
      </div>
      {match.sharedResets && match.slots && <details className={s.fold}>
        <summary>Shared scorecard · {match.mine} of 8 points</summary>
        <small>Both hunters get the same movements and targets. Dates use UTC+8.</small>
        <div className={s.scorecard}>
          <span>Challenge</span><span>You</span><span>Rival</span>
          {match.slots.map((slot,i)=>{
            const trial=getTrial('E',i===7?'weekly':'daily',slot.date)!;
            return <div key={i}>
              <span>{i===7?weeklyTheme(slot.date).name:'Day '+(i+1)} · {slot.date.slice(5)}
                <small>{trial.movements.map((m,n)=>MOVES[m].name+' '+trial.goals[n]+(m==='plank'?'s':'')).join(' · ')}</small>
              </span>
              <b>{slot.mine?'✓':'–'}</b><b>{slot.theirs?'✓':'–'}</b>
            </div>;
          })}
        </div>
      </details>}
      {starts && <strong>Starts {new Date(starts).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</strong>}
      <small>{match.state==='finished'?'Ended':'Ends'} {until}</small>
      {match.state==='finished' && readProgression().rank!=='E' && <Link className={s.secondary}
        to="/feed" state={{draft:'Finished my seven-day hunter duel with '+match.mine+' points!'}}>Draft duel update</Link>}
      {match.state==='active' && (match.dailyDone ? <strong>Daily point earned</strong>
        : <Link className={s.action} to="/arena?mode=daily">Open daily challenge</Link>)}
      {match.state!=='finished' && match.sharedResets && (
        match.weeklyDone ? <strong>Weekly point earned</strong>
          : !match.weeklyOpen
            ? <small>Weekly point opens {new Date(match.weeklyAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</small>
            : <Link className={s.secondary} to="/arena?mode=weekly">Open weekly challenge</Link>
      )}
    </>}
    {hub && !hub.expires && (!match || match.state==='finished') && <>
      <p>Compete for points in camera-checked daily and weekly trials. Your rival sees your hunter name and score for each trial.</p>
      <button className={s.action} disabled={busy} onClick={()=>void update('queue')}>Find ranked opponent</button>
      <small>Search for up to 24 hours for the closest duel rating in PvP rank {hub.tier}. Invitations also require the same PvP rank.</small>
      <span className={s.label}>Private duel · Unrated</span>
      <button className={s.secondary} disabled={busy} onClick={()=>void update('create')}>Create invitation</button>
      <form className={s.rows} onSubmit={e=>{e.preventDefault();void update('join',code.trim());}}>
        <input aria-label="Opponent’s invitation code" placeholder="Paste invitation code" value={code} onChange={e=>setCode(e.target.value)} maxLength={50}/>
        <button className={s.secondary} disabled={busy || !code.trim()}>Join duel</button>
      </form>
    </>}
    {error && <p role="alert" className={s.danger}>{error}</p>}
    <details className={s.fold}>
      <summary>Rules, rating &amp; rewards</summary>
      {match && match.state!=='waiting' && !match.sharedResets
        ? <p>Each daily or weekly challenge started and cleared during this duel earns one point.</p>
        : <p>Duels start at the next midnight (UTC+8) after joining. Earn one point for each camera-checked trial that opens and clears during the duel. Seven dailies and one weekly count. Ties stand.</p>}
      <p>Ranked win +16 · Loss −16 · Draw 0. Private invitations and rematches are unrated.</p>
      <p>Blocked hunters cannot join. Blocking your rival cancels the duel.</p>
      <Link className={s.back} to="/profile/achievements">Hunter Journey · Earn 50 Gold once by scoring at least one point in a finished duel.</Link>
    </details>
    {!!hub?.history.length && <details className={s.fold} open={hub.history.some(item=>item.requested)}>
      <summary>Rival history · Last {hub.history.length}</summary>
      {hub.history.map(item=><div key={item.id} className={s.rows}>
        <div className={s.row}><span>{item.name}<small>{new Date(item.ends_at).toLocaleDateString()} · {item.wins}W / {item.losses}L / {item.meetings-item.wins-item.losses}D</small></span>
          <b>{item.mine} – {item.theirs}</b></div>
        <small>{item.ranked?'Ranked · '+(item.delta>0?'+':'')+item.delta+' rating':'Private · Unrated'}</small>
        {!hub.expires && (!match || match.state==='finished') &&
          <button className={s.secondary} disabled={busy} onClick={()=>void update('rematch',item.id)}>
            {item.requested?'Accept rematch':'Request rematch'} · Unrated</button>}
      </div>)}
    </details>}
    </div>
  </section>;
}
