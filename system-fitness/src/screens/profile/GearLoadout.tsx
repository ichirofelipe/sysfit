import { gateWeaponDamage, gearStats, perk } from '../../lib/dungeon';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Crown, Feather, Orbit, PawPrint, Plus, Shield, Sword } from 'lucide-react';
import { CombatBonuses, ItemArt, Loadout } from '../../components/HunterKit';
import { Popup } from '../../components/Popup/Popup';
import { evolution, type Item } from '../../services/forge';
import s from './GearLoadout.module.css';

const slots = [
  ['Head',Crown],['Armor',Shield],['Back',Feather],
  ['Weapon',Sword],['Aura',Orbit],['Companion',PawPrint],
] as const;

function Backpack({items, inspect}:{items:Item[]; inspect:(id:string)=>void}) {
  return <div className={s.inventory}>
    {items.map(item=>{
      const detail=item.slot==='Companion'?evolution(item):item.bonus?perk(item):item.slot;
      const label=[item.label,item.rarity,detail,item.worn && 'Equipped'].filter(Boolean).join(' · ');
      return <button key={item.item} data-equipped={item.worn} onClick={()=>inspect(item.item)}
        aria-haspopup="dialog" aria-label={label} title={label}>
        <ItemArt piece={item}/>
        {item.worn && <Check className={s.equipped} size={16} strokeWidth={3} aria-hidden/>}
        <span>{item.label}</span>
        <small>{detail}</small>
      </button>;
    })}
  </div>;
}

export function GearLoadout({owned, inspect}:{owned:Item[]; inspect:(id:string)=>void}) {
  const [slotChoice,setSlotChoice]=useState<Item['slot']>();
  const worn=owned.filter(i=>i.worn);
  const weapon=worn.find(i=>i.slot==='Weapon');
  const spare=owned.filter(i=>!i.worn);
  const choices=spare.filter(i=>i.slot===slotChoice);
  const source=slotChoice==='Companion'?'companions':'gear';
  return <>
    <section className={s.section} aria-label="Current loadout">
      <div className={s.heading}><h2>Equipped</h2><span>{worn.length} / {slots.length} slots</span></div>
      <div className={s.display}>
        <Loadout items={worn}>
          <div className={s.grid}>
            {slots.map(([slot,Icon])=>{
              const active=worn.find(i=>i.slot===slot);
              const options=spare.filter(i=>i.slot===slot);
              const choice=active??(options.length===1?options[0]:undefined);
              const label=slot+' '+(active?.label??(options.length?options.length+' available':'Empty'));
              return <button key={slot} className={s.slot} data-filled={!!active} title={label}
                aria-label={label} aria-haspopup="dialog" onClick={()=>choice?inspect(choice.item):setSlotChoice(slot)}>
                {active?<ItemArt piece={active}/>:<Icon aria-hidden size={20}/>}
                <span>{slot==='Companion'?'Pet':slot}</span>
                {!active && !!options.length && <Plus className={s.add} size={14} aria-hidden/>}
              </button>;
            })}
          </div>
        </Loadout>
        <CombatBonuses stats={gearStats(worn)} gateAttack={weapon && gateWeaponDamage[weapon.item]} showEmpty/>
      </div>
    </section>
    <section className={s.section} aria-label="Owned items">
      <div className={s.heading}><h2>Backpack</h2><span>{owned.length} owned</span></div>
      {owned.length?<Backpack items={owned} inspect={inspect}/>:<p>Your gear and companions will appear here. Tap an empty slot to find your first item.</p>}
    </section>
    {slotChoice && (choices.length?
      <Popup title={slotChoice} eyebrow="Choose from backpack" onClose={()=>setSlotChoice(undefined)}>
        <Backpack items={choices} inspect={id=>{setSlotChoice(undefined);inspect(id);}}/>
      </Popup>:
      <Popup title={slotChoice} eyebrow="Empty slot" onClose={()=>setSlotChoice(undefined)}
      footer={<Link className={s.link} to={'/store/forge?tab='+source}>
        {source==='companions'?'Browse companions':'Browse equipment'}
        <ChevronRight size={16}/>
      </Link>}>
      <p>{slotChoice==='Aura'?'Equip a halo for Guard or craft the Warden set to claim its aura.':
        slotChoice==='Head'?'Look for helmets and hoods with Agility or earn the Warden Helmet recipe in a weekly clan raid.':
        slotChoice==='Companion'?'Choose a companion in the Forge. Equip it here to earn evolution progress.':
        'You don’t own an item for this slot yet. Check the Forge for available gear.'}</p>
    </Popup>)}
  </>;
}
