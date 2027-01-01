import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, Gift, Pin, Trophy, X } from 'lucide-react';
import { Hub } from '../../components/Hub/Hub';
import { Rewards, WalletBadges } from '../../components/HunterTokens';
import { Popup } from '../../components/Popup/Popup';
import { RankSigil } from '../../components/RankSigil/RankSigil';
import type { Rank } from '../../domain/types';
import { portraits, resolveArt } from '../../lib/hunterArt';
import { readProgression } from '../../services/sessionPersistence';
import { syncSupabasePlayerCompatibilityState } from '../../services/supabasePlayerState';
import { useMissionDay } from '../../services/useMissionDay';
import { useAuthStore } from '../../stores/useAuthStore';
import { useRecord } from '../arena/useRecord';
import { TrophyCase } from '../store/TrophyCase';
import { achievements, ready, requestPath, type Achievement, type Path } from './achievementData';
import s from './Achievements.module.css';

const tabs=['All','Journey','Arena','Trophies'] as const;
const bulk='all-achievements';

export function Achievements(){
  const owner=useAuthStore(state=>state.currentUser?.id);
  const day=useMissionDay();
  return <Hub>{owner && <Board key={owner+day} owner={owner}/>}</Hub>;
}

function Board({owner}:{owner:string}){
  const {record,error,reload}=useRecord();
  const [params,setParams]=useSearchParams();
  const tab=tabs.find(t=>t.toLowerCase()===params.get('view'))??'All';
  const [path,setPath]=useState<Path>();
  const [failure,setFailure]=useState('');
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState('');
  const pending=useRef(false);
  const [showPins,setShowPins]=useState(false);
  const [receipt,setReceipt]=useState<Path['received']>();
  const sex=useAuthStore(state=>state.currentUser?.sex);
  const {rank}=readProgression();
  const art=portraits[resolveArt(record?.art,rank,sex)];
  const stats=record?.stats;
  const collection=stats?.collection;

  useEffect(()=>{
    let live=true;
    requestPath(owner).then(data=>{
      if(!live)return;
      setPath(data);
      if(retry)void syncSupabasePlayerCompatibilityState(owner).catch(()=>{
        if(live)setFailure('Couldn’t sync the wallet. Refresh to try again.');
      });
    },()=>{
      if(live)setFailure('Couldn’t load achievements.');
    });
    return ()=>{live=false;};
  },[owner,retry]);

  useEffect(()=>{
    if(!receipt)return;
    const timer=window.setTimeout(()=>setReceipt(undefined),4500);
    return ()=>window.clearTimeout(timer);
  },[receipt]);

  async function collect(id:string){
    if(pending.current)return;
    pending.current=true;
    setBusy(id);
    setFailure('');
    setReceipt(undefined);
    try{
      const next=await requestPath(owner,id);
      setPath(next);
      setReceipt(next.received);
      await syncSupabasePlayerCompatibilityState(owner).catch(()=>setFailure('Rewards saved. Refresh to sync your wallet.'));
    }catch{
      setFailure('Couldn’t confirm this claim. Refresh to check your rewards.');
    }finally{
      pending.current=false;
      setBusy('');
    }
  }

  const rows=path?achievements(path):[];
  const claimable=rows.filter(ready).length;
  const unlocked=rows.filter(r=>r.claimed).length+claimable;
  const visible=tab==='All'?rows:rows.filter(row=>row.group===tab);
  return <div className={s.page}>
    <header className={s.header}>
      <Link aria-label="Back" to="/profile"><ArrowLeft size={20}/></Link>
      <h1>Achievements</h1>
      {path?.balance && <WalletBadges {...path.balance}/>}
    </header>
    {failure && <div role="alert" className={s.notice}>{failure}
      <button disabled={!!busy} onClick={()=>{setFailure('');setPath(undefined);setRetry(n=>n+1);}}>Refresh</button>
    </div>}
    {!path && !failure && <p role="status">Loading achievements…</p>}
    {path && <div className={s.layout}>
      <aside className={s.summary}>
        <img className={s.hunter} src={art} alt=""/>
        <div className={s.journey}>
          <h2><Trophy size={16} aria-hidden/> Hunter journey</h2>
          <div className={s.total}><strong>{unlocked}</strong> / {rows.length} unlocked</div>
          <div className={s.track}><i style={{width:100*unlocked/Math.max(1,rows.length)+'%'}}/></div>
          {path.balance && claimable>0?
            <button disabled={!!busy} className={s.claim} onClick={()=>void collect(bulk)}>
              <Gift size={16} aria-hidden/>{busy===bulk?'Claiming…':'Claim all · '+claimable}
            </button>:
            <button className={s.pins} disabled={!collection} onClick={()=>setShowPins(true)} aria-haspopup="dialog">
              <Trophy size={15}/> Trophy case <ChevronRight size={15}/>
            </button>}
        </div>
      </aside>
      <section className={s.list} aria-label="Achievement rewards">
        <div className={s.tabs} role="group" aria-label="Filter achievements">
          {tabs.map(t=><button key={t} aria-pressed={tab===t}
            onClick={()=>setParams(t==='All'?{}:{view:t.toLowerCase()},{replace:true})}>
            {t}{t!=='All' && rows.some(r=>r.group===t && ready(r)) && <i aria-hidden/>}
          </button>)}
        </div>
        {tab==='Trophies' && <>
          {collection && <button className={s.pins} onClick={()=>setShowPins(true)} aria-haspopup="dialog">
            <Pin size={16}/> Pin trophies <span>{collection.pins.length} / 3</span><ChevronRight size={16}/>
          </button>}
          {error && <button className={s.pins} onClick={reload}>Trophies unavailable · Retry</button>}
          {!error && !record && <small role="status">Loading trophy case…</small>}
        </>}
        {visible.map(row=><AchievementRow key={row.id} row={row} busy={busy} collect={collect}/>)}
        {!visible.length && <p className={s.notice}>No achievements in this category yet.</p>}
      </section>
    </div>}
    {receipt && <div className={s.toast} role="status">
      <Check size={17}/>{receipt.count?'Claimed':'Already claimed'}
      {receipt.count>0 && <Rewards value={receipt}/>}
      <button aria-label="Dismiss" onClick={()=>setReceipt(undefined)}><X size={15}/></button>
    </div>}
    {showPins && collection && <Popup title="Trophy case" icon={<Trophy/>} onClose={()=>setShowPins(false)}>
      <TrophyCase key={collection.pins.join()} collection={collection} reload={reload}
        available={path?.balance?rows.filter(t=>t.group==='Trophies').map(t=>t.id.slice('trophy-'.length)):undefined}/>
      {stats && <div className={s.history}>
        <b>Boss victories · {stats.raidWins}</b>
        {stats.medals.map(month=><span key={month}>Season crest · {month}</span>)}
        {path?.collection.map(id=><span key={id}>{['Dawn','Eclipse','Starfall'][Number(id.slice(-1))-1]} crest · {id.slice(7,14)}</span>)}
      </div>}
    </Popup>}
  </div>;
}

function AchievementRow({row,busy,collect}:{row:Achievement;busy:string;collect:(key:string)=>void}){
  const available=ready(row);
  const progress=row.claimed?row.goal:row.count;
  return <article className={s.row} data-state={row.claimed?'claimed':available?'ready':'locked'}>
    <div className={s.medal} aria-hidden>
      {row.id.startsWith('trophy-rank-') && row.id!=='trophy-rank-Monarch'?
        <RankSigil rank={row.id.slice('trophy-rank-'.length) as Rank} size={56} animated={false}/>:
        <img src={row.image} loading="lazy" alt=""/>}
    </div>
    <div className={s.detail}>
      <h3>{row.title}</h3>
      <p>{row.hint}</p>
      <div className={s.progress}>
        <div className={s.track}><i style={{width:100*progress/row.goal+'%'}}/></div>
        <span>{progress} / {row.goal}</span>
      </div>
    </div>
    <div className={s.action}>
      {row.claimed?<span className={s.done}><Check size={14} aria-hidden/>Claimed</span>:
        available?<button className={s.claim} disabled={!!busy} aria-label={'Claim '+row.title}
          onClick={()=>collect(row.id)}>{busy===row.id?'…':'Claim'}</button>:
        <Link to={row.to} aria-label={'Go to '+row.title}>Go <ChevronRight size={14} aria-hidden/></Link>}
      {!row.claimed && <Rewards value={row}/>}
    </div>
  </article>;
}
