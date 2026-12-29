import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Search, Shield } from 'lucide-react';
import { computeSocialUnlocks } from '../../lib/formulas';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import type { ClanSummary } from '../../domain/types';
import { PopupEmpty } from '../../components/Popup/PopupContent';
import a from '../arena/Arena.module.css';
import s from './Social.module.css';

export function ClanBrowserScreen() {
  const [clans, setClans]=useState<ClanSummary[]>();
  const [search,setSearch]=useState('');
  const [attempt,retry]=useState(0);
  const [error,setError]=useState(false);
  const unlocks=computeSocialUnlocks(readProgression().rank);
  useEffect(()=>{
    let active=true;
    if(unlocks.canJoinClan) services.social.getClans().then(rows=>{if(active)setClans(rows);},
      ()=>{if(active)setError(true);});
    return ()=>{active=false;};
  },[unlocks.canJoinClan,attempt]);
  if(!unlocks.canJoinClan)return <Link className={a.action} to="/arena?mode=rank">Reach Rank D to join clans</Link>;
  const results=clans?.filter(clan=>[clan.name,clan.tag,clan.focus].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <div className={a.stack}>
    <div className={a.head}><h1>Browse clans</h1>
      <Link className={a.back} to="/social/my-clan">My clan</Link>
      {unlocks.canCreateClan && <Link className={a.secondary} to="/social/clan/create">Create clan</Link>}
    </div>
    <label className={s.searchBar}><Search size={19} color="var(--sky)"/>
      <input type="search" aria-label="Search clans" placeholder="Search by name, tag or focus" value={search} onChange={e=>setSearch(e.target.value)}/>
    </label>
    {error?<p role="alert">Could not load clans. <button onClick={()=>{setError(false);retry(n=>n+1);}}>Retry</button></p>:!results?<p role="status">Loading clans…</p>:
      !results.length?<PopupEmpty icon={Shield} title={clans?.length?'No matches':'No clans yet'}>
        {clans?.length?'Try another clan name or focus.':'New clans will appear here.'}
      </PopupEmpty>:results.map(clan=>
        <Link key={clan.id} className={s.clanItem} to={'/social/clan/'+clan.id}>
          <img width="42" src={'/arena/icon-'+(clan.emblem??4)+'.webp'} alt=""/>
          <div className={s.clanInfo}>
            <h3>{clan.name} · {clan.tag}</h3>
            <p>{clan.memberCount} members {clan.memberCount>0?'· Rank '+clan.avgRank:'· Be the first'}</p>
            <small>{clan.focus} · {clan.membership==='open'?'Open':'Invite only'}</small>
          </div>
          <ChevronRight size={20}/>
        </Link>)}
    {!unlocks.canCreateClan && <p>Clan creation unlocks at Rank A.</p>}
    <Link className={a.back} to="/feed">Community feed</Link>
  </div>;
}
