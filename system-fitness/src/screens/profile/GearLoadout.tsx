import { perk, gearStats, fullSet } from '../../lib/dungeon';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Crown, Feather, Hammer, Orbit, PawPrint, Shield, Sword } from 'lucide-react';
import { CombatBonuses, ItemArt, Loadout } from '../../components/HunterKit';
import { Popup } from '../../components/Popup/Popup';
import { evolution, type Item } from '../../services/forge';
import s from './GearLoadout.module.css';

const slots = [
  ['Head',Crown],['Armor',Shield],['Weapon',Sword],
  ['Back',Feather],['Aura',Orbit],['Companion',PawPrint],
] as const;

function Backpack({items, inspect}:{items:Item[]; inspect:(id:string)=>void}) {
  return <div className={s.inventory}>
    {items.map(item=><button key={item.item} onClick={()=>inspect(item.item)} aria-haspopup="dialog">
      <ItemArt piece={item}/>
      <span>{item.label}<small>{item.slot==='Companion'?evolution(item):item.bonus?item.rarity+' · '+perk(item):item.slot}</small></span>
      <ChevronRight aria-hidden size={16}/>
    </button>)}
  </div>;
}

export function GearLoadout({owned, inspect}:{owned:Item[]; inspect:(id:string)=>void}) {
  const [slotChoice,setSlotChoice]=useState<Item['slot']>();
  const worn=owned.filter(i=>i.worn);
  const spare=owned.filter(i=>!i.worn);
  const choices=spare.filter(i=>i.slot===slotChoice);
  const source=slotChoice==='Companion'?'companions':'gear';
  return <>
    <section className={s.section} aria-label="Current loadout">
      <div className={s.heading}><h2>Equipped</h2><span>{worn.length} / {slots.length} slots</span></div>
      <div className={s.grid}>
        {slots.map(([slot,Icon])=>{
          const active=worn.find(i=>i.slot===slot);
          const options=spare.filter(i=>i.slot===slot);
          const choice=active??(options.length===1?options[0]:undefined);
          return <button key={slot} className={s.slot} data-filled={!!active}
            aria-haspopup="dialog" onClick={()=>choice?inspect(choice.item):setSlotChoice(slot)}>
            <span>{slot}{active && <Check size={12} aria-hidden/>}</span>
            {active?<ItemArt piece={active}/>:<Icon aria-hidden size={27}/>}
            <b>{active?.label??(options.length?options.length+' available':'Empty')}</b>
          </button>;
        })}
      </div>
      <CombatBonuses stats={gearStats(worn)}/>
      {!!worn.length && <details className={s.preview}>
        <summary>Loadout &amp; bonuses</summary>
        <Loadout items={worn}/>
        <div className={s.buffs}>
          {worn.filter(i=>!i.bonus).map(i=><span key={i.item}>{perk(i)}</span>)}
          {fullSet(worn.map(i=>i.item)) && <strong>Warden set · Gold Power attacks shield the next enemy combo</strong>}
        </div>
      </details>}
    </section>
    <section className={s.section} aria-label="Unequipped items">
      <div className={s.heading}><h2>Backpack</h2><span>{spare.length} unequipped</span></div>
      {spare.length?<Backpack items={spare} inspect={inspect}/>:<p>{owned.length?'All your items are equipped. Tap a slot to inspect or unequip an item.':
        'Your gear and companions will appear here. Get your first item in the Hunter forge.'}</p>}
    </section>
    <Link className={s.link} to="/arena/dungeon"><Sword size={18}/>Dungeon Gates<ChevronRight size={16}/></Link>
    <Link className={s.link} to="/store/forge?tab=gear"><Hammer size={18}/>Browse Hunter forge<ChevronRight size={16}/></Link>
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
