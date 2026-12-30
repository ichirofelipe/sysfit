import { perk, statLabels, type GearStats } from '../lib/dungeon';
import { useEffect, useId, useState } from 'react';
import { Popup } from './Popup/Popup';
import { useAuthStore } from '../stores/useAuthStore';
import { evolution, origin, ownership, type Piece } from '../services/forge';
import s from './HunterKit.module.css';

export function ItemArt({piece}:{piece:Pick<Piece,'art'>}){
  const relic=piece.art>=16;
  const x=piece.art%4, y=Math.floor((piece.art-(relic?16:0))/4);
  return <span className={s.sprite} data-relic={relic} aria-hidden="true"
    style={{backgroundPosition:(100*x/3)+'% '+(100*y/(relic?4:3))+'%'}}/>;
}

export function CombatBonuses({stats}:{stats?:GearStats|null}){
  if(!stats||!Object.values(stats).some(Boolean))return null;
  return <div className={s.bonuses} aria-label="Relic bonuses">
    {(Object.keys(statLabels) as (keyof GearStats)[]).map(key=>
      <span key={key} data-active={stats[key]>0}><b>+{stats[key]}{key==='guard'?'%':''}</b>{statLabels[key]}</span>)}
  </div>;
}

export function KitIcons({items}:{items:Piece[]}){
  return <span className={s.icons}>{items.map(p=><span key={p.item} role="img" aria-label={p.label} title={p.label} data-stage={evolution(p)}>
    <ItemArt piece={p}/>
  </span>)}</span>;
}

export function Loadout({items}:{items:Piece[]}){
  const gradient=useId();
  const pet=items.find(i=>i.slot==='Companion');
  return <div className={s.showcase} role="img" aria-label={items.map(i=>i.label).join(', ')||'Empty equipment display'}>
    <div className={s.halo}/>
    <svg className={s.form} viewBox="0 0 160 180" aria-hidden="true">
      <defs><linearGradient id={gradient} x2="100%" y2="100%">
        <stop stopColor="#326298"/><stop offset=".48" stopColor="#0b1d31"/><stop offset="1" stopColor="#3678ad"/>
      </linearGradient></defs>
      <g fill={'url(#'+gradient+')'} stroke="#78c7fa" strokeWidth=".8">
        <path d="M61 58 59 26 80 8 101 26 99 58 80 79Z"/>
        <path d="M60 39 80 50 100 39 94 52 80 59 66 52Z" fill="#67dcff"/>
        <path d="M58 64 80 82 102 64 138 79 154 116 119 126 106 166 80 176 54 166 41 126 6 116 22 79Z"/>
        <path d="M24 80 56 95 80 126 104 95 136 80 114 127 80 148 46 127Z"/>
        <path d="M80 93 90 108 80 122 70 108Z" fill="#74c5ff"/>
      </g>
    </svg>
    {items.map(i=><div key={i.item} className={s.layer} data-slot={i.slot} data-stage={evolution(i)}>
      <ItemArt piece={i}/>
    </div>)}
    {pet && <span className={s.pet}>{pet.label} · {evolution(pet)}</span>}
  </div>;
}

export function Provenance({piece}:{piece:Piece}){
  const owner=useAuthStore(st=>st.currentUser?.id);
  const [rate,setRate]=useState<number|null>();
  useEffect(()=>{
    if(!owner)return;
    let live=true;
    void ownership(owner,piece.item).then(result=>{if(live)setRate(result.percent);},()=>{});
    return ()=>{live=false;};
  },[owner,piece.item,piece.acquired]);
  const dates=[['Acquired',piece.acquired],['Juvenile',piece.juvenile],['Awakened',piece.awakened],['Ascended',piece.ascended]];
  return <div className={s.details}>
    <strong>{piece.rarity && piece.rarity+' · '}{perk(piece)}</strong>
    {!!piece.bonus && <p>Active in Dungeon Gates and Hunter Stats matches. Locks in at entry. {piece.slot==='Aura' && 'Guard reduces incoming damage before rounding.'}</p>}
    {piece.iron>0 && <p>With the Warden helmet, armor and sword equipped, a gold Power attack blocks the next enemy combo in Dungeon Gates.</p>}
    {piece.item==='solar' && <p>Every 10 qualifying workouts or clears with these wings grant an extra point toward awakening. The final mastery challenge is still required.</p>}
    <p>{origin(piece)}</p>
    {rate!==undefined && <div><span>Ownership</span><span>{rate===null?'Stats need 20 hunters':(rate===0 && piece.acquired?'<0.1':rate)+'% of hunters'}</span></div>}
    {dates.map(([name,date])=>date && <div key={name}><span>{name}</span>
      <time dateTime={date}>{new Date(date).toLocaleDateString(undefined,{dateStyle:'medium',timeZone:'Asia/Manila'})}</time></div>)}
  </div>;
}

export function InspectKit({items}:{items:Piece[]}){
  const [id,select]=useState('');
  const chosen=items.find(i=>i.item===id);
  if(!items.length)return null;
  return <section className={s.inspect}>
    <h3>Equipped gear</h3>
    <Loadout items={items}/>
    <div className={s.pieces}>{items.map(i=><button key={i.item} onClick={()=>select(i.item)}>
      <ItemArt piece={i}/>{i.label}
    </button>)}</div>
    {chosen && <Popup title={chosen.label} eyebrow={chosen.slot==='Companion'?evolution(chosen):chosen.slot}
      onClose={()=>select('')}>
      <div className={s.focus}><ItemArt piece={chosen}/></div>
      <Provenance piece={chosen}/>
    </Popup>}
  </section>;
}
