import { useState } from 'react';
import { pinned,trophies } from '../../lib/trophies';
import { pinTrophies,type Collection } from '../../services/arena';
import { TrophyTrim } from '../../components/TrophyTrim';
import s from './StoreScreen.module.css';

export function TrophyCase({collection,reload,available}:{collection:Collection;reload:()=>void;available?:string[]}){
  const [pins,setPins]=useState(collection.pins);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const owned=trophies.filter(t=>collection.earned.includes(t.id));
  const locked=trophies.filter(t=>!collection.earned.includes(t.id) && (!available || available.includes(t.id)));
  async function save(){
    setBusy(true);
    try {await pinTrophies(pins);reload();}
    catch {setMessage('Couldn’t save trophies. Try again.');}
    finally {setBusy(false);}
  }
  return <section className={s.collection}>
    <h2>Trophies · {owned.length} / {owned.length+locked.length}</h2>
    <p>Pin up to three. Your first pin sets your title and animated frame. Manage who sees them in Profile → Manage.</p>
    <div className={s.previewPins}><TrophyTrim pins={pins}/>{pinned(pins)[0]?.title??'Default title'} · {pins.length}/3</div>
    {owned.map(t=>{
      const index=pins.indexOf(t.id);
      return <button key={t.id} disabled={busy || (index<0 && pins.length>=3)}
        aria-pressed={index>=0} onClick={()=>{
          setMessage('');
          setPins(index<0?[...pins,t.id]:pins.filter(id=>id!==t.id));
        }}>
        <img src={t.image} alt=""/>{t.title}<b>{index<0?'Pin':'#'+(index+1)+' · Remove'}</b>
      </button>;
    })}
    {!!owned.length && <button disabled={busy || pins.join()===collection.pins.join()} className={s.equip} onClick={()=>void save()}>
      {busy?'Saving…':pins.join()===collection.pins.join()?'Card up to date':'Save hunter card'}
    </button>}
    {message && <p role="alert">{message}</p>}
    {!!locked.length && <details open={!owned.length}><summary>Unlock requirements · {locked.length}</summary>
      {locked.map(t=><div key={t.id}><img src={t.image} alt="" loading="lazy"/><span>{t.title}<small>{t.hint}</small></span></div>)}
    </details>}
  </section>;
}
