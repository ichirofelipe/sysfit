import { useEffect, useState } from 'react';
import { Check, ChevronsUp, LockKeyhole, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Popup } from '../../components/Popup/Popup';
import { readSupabasePremiumState } from '../../services/supabasePremium';
import type { Rank } from '../../domain/types';
import {
  hunterNames,hunterRanks,iconPath,isAuto,originals,portraitSets,portraits,rankArt,
  sets,setArt,variantFor,variants, type HunterArt,type IconChoice,
} from '../../lib/hunterArt';
import s from './PortraitPicker.module.css';

type Props = {
  userId:string; rank:Rank; sex?:string; icon:boolean; current?:IconChoice;
  photo:boolean; showcase?:boolean; busy?:boolean; error?:string; editingProfile?:boolean;
  close:()=>void; save:(choice:IconChoice)=>void;
};

export function PortraitPicker({userId,rank,sex,icon,current,photo,showcase,busy=false,error,editingProfile,close,save}:Props) {
  const [variant,setVariant]=useState(()=>variantFor(current,sex));
  const [owned,setOwned]=useState<string[]>();
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let live=true;
    void readSupabasePremiumState(userId).then(state=>{if(live)setOwned(state.ownedItemIds);},
      ()=>{if(live)setFailed(true);});
    return ()=>{live=false;};
  },[userId,retry]);
  const tier=hunterRanks.indexOf(rank);
  const auto=!photo && isAuto(current) && variant===variantFor(current,sex);
  // Keep unfinished profile edits on this page instead of linking out to the shop.
  const collection=editingProfile?sets.filter(id=>owned?.includes(id)):sets;
  function tile(key:HunterArt,label:string,locked=false) {
    const selected=!photo && current===key;
    return <button type="button" key={key} aria-label={hunterNames[key]} aria-pressed={selected}
      className={s.tile} disabled={busy || locked} data-locked={locked||undefined} onClick={()=>save(key)}>
      <img src={icon?iconPath(key):portraits[key]} alt="" loading="lazy"/>
      <span>{label}</span>
      {locked?<LockKeyhole size={14}/>:selected && <Check size={15}/>}
    </button>;
  }

  return <Popup title={icon?'Profile picture':'Hunter banner'} eyebrow={'Rank '+rank+' · '+(tier+1)+' / 9 unlocked'}
    onClose={()=>{if(!busy)close();}} footer={error?<p className={s.alert} role="alert">{error}</p>:undefined}>
    <div className={s.picker} aria-busy={busy}>
      <div className={s.switch} role="group" aria-label="Hunter version">
        {variants.map(v=><button key={v} disabled={busy} aria-pressed={variant===v} onClick={()=>setVariant(v)}>
          {v==='male'?'Male':'Female'}
        </button>)}
      </div>
      <button className={s.auto} disabled={busy} aria-pressed={auto} onClick={()=>save(`auto-${variant}`)}>
        <img src={iconPath(rankArt(rank,variant))} alt=""/>
        <span><strong>Follow my rank</strong><small>Updates with each promotion</small></span>
        {auto?<Check size={18}/>:<ChevronsUp size={20}/>}
      </button>
      {editingProfile?<p>Choose a picture to preview it, then tap Save profile to apply it.</p>:icon && <p>{photo?'Choosing an icon replaces your photo. You can switch back in Edit profile. ' : ''}
        {showcase?'Your shared card uses this picture.':'Turn on Show hunter card in Profile to share your picture.'}</p>}
      <h3>Rank portraits</h3>
      <div className={s.grid}>
        {hunterRanks.map((r,i)=>tile(rankArt(r,variant),r,i>tier))}
      </div>
      <p>Pick a rank to keep that look after promotion.</p>
      {(!owned || collection.length>0) && <><h3>Store collection</h3>
      {failed?<button className={s.retry} onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>Reload purchases</button>:
        !owned?<p>Loading collection…</p>:<div className={s.grid}>
          {collection.map(id=>owned.includes(id)?tile(setArt(id,variant),portraitSets[id].name):
            <Link key={id} className={s.tile} to={'/store?portrait='+id+'&variant='+variant}
              aria-label={'Preview '+portraitSets[id].name+' in store'}>
              <img src={iconPath(setArt(id,variant))} alt=""/>
              <span>{portraitSets[id].price} Gold</span><LockKeyhole size={14}/>
            </Link>)}
        </div>}</>}
      <h3>Originals</h3>
      <div className={s.originals}>
        {(Object.keys(originals) as (keyof typeof originals)[]).map(key=>tile(key,originals[key]))}
      </div>
      {icon && <button className={s.badge} disabled={busy} aria-pressed={current==='badge'&&!photo}
        onClick={()=>save('badge')}><Shield size={16}/> Use rank badge</button>}
    </div>
  </Popup>;
}
