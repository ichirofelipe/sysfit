import { perk } from '../../lib/dungeon';
import { GearLoadout } from '../profile/GearLoadout';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, ChevronRight, Coins, Hammer, History, LockKeyhole, PawPrint, Shield } from 'lucide-react';
import { Subpage } from '../../components/Hub/Hub';
import { Popup } from '../../components/Popup/Popup';
import { Rewards, TokenGuide, TokenIcon } from '../../components/HunterTokens';
import { ItemArt, Loadout, Provenance } from '../../components/HunterKit';
import { forge, historyPage, cost, victoryGoal, evolution, requirement, shortfall, type Entry, type Forge, type Item } from '../../services/forge';
import { useAuthStore } from '../../stores/useAuthStore';
import s from './ForgeScreen.module.css';

const tabs = [
  ['companions','Companions',PawPrint],['gear','Gear',Shield],['craft','Craft',Hammer],['history','Wallet',History],
] as const;
const errorText=(reason:unknown)=>reason instanceof Error?reason.message:'Unable to load the forge. Check your connection.';
const isCraft=(item:Item)=>item.iron>0 || item.item==='aura' || item.item==='sentinel';
function Wallet({owner}:{owner:string}){
  const [events,setEvents]=useState<Entry[]>([]);
  const [error,setError]=useState('');
  const [page,setPage]=useState<{before?:number}>({});
  const [more,setMore]=useState(false);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let live=true;
    void historyPage(owner,page.before).then(data=>{
      if(!live)return;
      setEvents(prior=>[...prior,...data.slice(0,20)]);
      setMore(data.length>20);
      setLoading(false);
    },err=>{if(live){setError(errorText(err));setLoading(false);}});
    return ()=>{live=false;};
  },[owner,page]);
  const signed=(n:number)=>(n>0?'+':'')+n;
  return <section className={s.list}>
    <h2>Transaction history</h2>
    <Link className={s.secondary} to="/arcade">Play Rune Recall · Up to 30 Gold daily <ChevronRight size={16}/></Link>
    <p>Only you can see this record. Gold uses your existing coin balance.</p>
    {events.map(e=><div className={s.entry} key={e.id}>
      <div><strong>{e.reason}</strong><small>{new Date(e.recorded_at).toLocaleString()}</small></div>
      <div data-spend={e.gold<0 || e.tokens<0 || e.iron<0}>
        {!!e.gold && <b>{signed(e.gold)} Gold</b>}
        {!!e.tokens && <b><TokenIcon size={16}/> {signed(e.tokens)} Tokens</b>}
        {!!e.iron && <b>{signed(e.iron)} Iron</b>}
        <small>{e.balance} Gold left</small>
      </div>
    </div>)}
    {loading?<p role="status">Refreshing wallet…</p>:error?<p role="alert">{error}</p>:!events.length?<p>No transactions yet. Earn Gold from your first mission.</p>:null}
    {!loading && (more || error) && <button className={s.secondary} onClick={()=>{
      setLoading(true);setError('');setPage({before:events.at(-1)?.id});
    }}>{error?'Retry':'Older transactions'}</button>}
  </section>;
}

function Evolution({item}:{item:Item}){
  const steps=[
    ['Hatchling','Equip this companion to begin',item.owned],
    ['Juvenile',item.sessions+' / 10 full workouts',!!item.juvenile],
    ['Awakened',item.clears+' / 15 Arena clears',!!item.awakened],
    ['Ascended','Clear '+({daily:'a Daily Trial',weekly:'a Weekly Trial',raid:'a Boss Raid phase',survival:'nine Survival stages'}[item.mastery??'']??'a challenge')+' after awakening',!!item.ascended],
  ] as const;
  return <section className={s.steps}>
    <h3>Evolution</h3>
    <p>Complete each stage in order while equipped. Switching companions keeps your progress.</p>
    {steps.map(([name,task,done])=><div key={name} data-done={done}>
      <b>{done && <Check size={14}/>}{name}</b><span>{task}</span>
    </div>)}
  </section>;
}

export function ForgeScreen(){
  const owner=useAuthStore(st=>st.currentUser?.id);
  return <Subpage title="Hunter forge" back="/store">
    {owner && <Workshop key={owner} owner={owner} personal={false}/>}
  </Subpage>;
}

export function EquipmentInventory(){
  const owner=useAuthStore(st=>st.currentUser?.id);
  return owner?<Workshop key={owner} owner={owner} personal/>:null;
}

function Workshop({owner,personal}:{owner:string;personal:boolean}){
  const [params,setParams]=useSearchParams();
  const tab=tabs.find(([id])=>id===params.get('tab'))?.[0]??'companions';
  const [state,setState]=useState<Forge>();
  const [selection,select]=useState('');
  const [tokens,showTokens]=useState(false);
  const [slot,filterSlot]=useState('All');
  const [tier,filterTier]=useState('All tiers');
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [version,reload]=useState(0);
  useEffect(()=>{
    let live=true;
    void forge(owner).then(next=>{if(live)setState(next);},e=>{if(live)setError(errorText(e));});
    return ()=>{live=false;};
  },[owner,version]);

  async function change(item:Item){
    if(saving || (personal && !item.owned))return;
    setSaving(true);setError('');setNotice('');
    const action=!item.owned?'buy':item.worn?'remove':'equip';
    try{
      const next=await forge(owner,action,item.item);
      setState(next);
      if(action!=='buy')select('');
      setNotice(item.label+(action==='buy'?' added to your collection.':action==='equip'?' equipped.':' removed.'));
    }catch(e){setError(errorText(e));}
    finally{setSaving(false);}
  }
  if(!state)return <>
    {error?<><p role="alert">{error}</p><button className={s.secondary} onClick={()=>{setError('');reload(n=>n+1);}}>Retry</button></>:<p role="status">Loading collection…</p>}
  </>;
  const shown=state.items.filter(i=>tab==='companions'?i.slot==='Companion':tab==='craft'?isCraft(i):i.slot!=='Companion');
  if(tab==='craft')shown.sort((a,b)=>Number(a.item==='sentinel')-Number(b.item==='sentinel'));
  const worn=state.items.filter(i=>i.worn);
  const relics=shown.some(i=>i.bonus);
  const listings=tab!=='gear'?shown:shown.filter(i=>(slot==='All'||slot===i.slot) &&
    (tier==='All tiers'||tier===(i.rarity??'Classic'))).sort((a,b)=>(a.bonus||5)-(b.bonus||5));
  const pet=worn.find(i=>i.slot==='Companion');
  const owned=state.items.filter(i=>i.owned);
  const selected=(personal?owned:state.items).find(i=>i.item===selection);
  const replaced=selected && worn.find(i=>i.slot===selected.slot && i.item!==selected.item);
  const lock=selected?requirement(selected,state):'';
  const need=selected?shortfall(selected,state):'';
  function close(){
    if(!saving){select('');setError('');}
  }
  return <>
    {!selection && notice && <p className={s.notice} role="status">{notice}</p>}
    {personal?<GearLoadout owned={owned} inspect={select}/>:<>
      <div className={s.wallet}>
        <span><Coins size={16}/>{state.gold} Gold</span>
        <button onClick={()=>showTokens(true)} aria-label={state.tokens+' Tokens, view weekly rewards'}><TokenIcon/>{state.tokens} Tokens <ChevronRight size={13}/></button>
        <span><Hammer size={16}/>{state.iron} Iron</span>
      </div>
      {tokens && <TokenGuide close={()=>showTokens(false)}/>}
      <nav className={s.tabs} aria-label="Forge sections">
        {tabs.map(([id,name,Icon])=><button key={id} aria-pressed={tab===id}
          onClick={()=>{setParams({tab:id},{replace:true});setNotice('');}}><Icon size={18}/>{name}</button>)}
      </nav>
      {tab==='history'?<Wallet owner={owner}/>:<>
        <div className={s.head}><h2>{tab==='craft'?'Iron Warden set':tab==='gear'?'Hunter equipment':'Companions'}</h2>
          {tab!=='craft' && <span>{shown.filter(i=>i.owned).length} / {shown.length}</span>}</div>
        {tab==='craft'?<>
          <p className={s.note}>Help defeat the boss in separate weeks. One win unlocks the helmet recipe, two unlock the armor and three unlock the sword. Wins stay on your record.</p>
          <div className={s.progress}>
            <span>Warden set <b>{state.items.filter(i=>i.iron && i.owned).length} / 3</b></span>
            <span>Your winning weeks <b>{state.wins}</b></span>
          </div>
          <p className={s.note}>Earn 2 Iron fragments per daily raid clear. Craft all three pieces to claim the aura.</p>
        </>:
          tab==='gear'?<>
            <p className={s.note}>{relics?'Equip one piece per slot. Relics boost Dungeon Gates and Hunter Stats matches. Your fitness scores stay unchanged.':'Classic gear and companions give perks in Dungeon Gates and workouts.'}</p>
            <div className={s.filters}>
              <select aria-label="Equipment slot" value={slot} onChange={e=>filterSlot(e.target.value)}>
                {['All','Weapon','Armor','Head','Back','Aura'].map(v=><option key={v} value={v}>{v==='All'?'All slots':v}</option>)}
              </select>
              {relics && <select aria-label="Equipment rarity" value={tier} onChange={e=>filterTier(e.target.value)}>
                {['All tiers','Uncommon','Rare','Epic','Legendary','Classic'].map(v=><option key={v}>{v}</option>)}
              </select>}
            </div>
            {!listings.length && <button className={s.secondary} onClick={()=>{filterSlot('All');filterTier('All tiers');}}>No matching pieces · Reset filters</button>}
          </>:
          <p className={s.note}>{pet?pet.label+' · '+evolution(pet)+' · '+(pet.ascended?'Mastery complete':pet.awakened?'Next mastery clear · '+pet.mastery:pet.juvenile?pet.clears+' / 15 Arena clears':pet.sessions+' / 10 full workouts'):
            'Equip a companion to evolve it through full workouts and camera-checked Arena clears.'}</p>}
        <div className={s.grid}>
          {listings.map(i=>{
            const blocked=requirement(i,state);
            return <button className={s.tile} key={i.item} data-rarity={i.rarity} data-equipped={i.worn} onClick={()=>{select(i.item);setNotice('');}}>
              <span className={s.top}>{i.worn?<><Check size={13}/> Equipped</>:i.owned?'Owned':blocked?<><LockKeyhole size={12}/>{blocked}</>:isCraft(i)?'Forge':i.required_rank+' Rank'}</span>
              <ItemArt piece={i}/>
              {i.rarity && <span className={s.tier}>{i.rarity} · {i.slot}</span>}
              <strong>{i.label}</strong>
              <span className={s.perk}>{perk(i)}</span>
              {(!i.owned||!i.rarity) && <small>{i.owned?i.slot==='Companion'?evolution(i):i.slot:i.tokens?<Rewards value={i}/>:cost(i)}</small>}
            </button>;
          })}
        </div>
        <Link className={s.secondary} to={tab==='craft'?'/arena?mode=raid':'/arena'}>{tab==='craft'?'Enter boss raids':'Earn Gold and Tokens in Arena'}<ChevronRight size={16}/></Link>
        <details className={s.help}><summary>Currency and visibility</summary>
          <p>Tap your Token balance for weekly challenges. Your first camera-checked raid clear of the day gives 2 Iron fragments. A weekly win counts when you contribute and your clan clears all three phases with at least two hunters.</p>
          <p>Enable Show hunter card and game stats sharing in Profile to show equipped items. Stealth and blocks still apply. Wallet activity stays private.</p>
        </details>
      </>}
    </>}
    {selected && <Popup title={selected.label} eyebrow={selected.slot+' · '+(selected.worn?'Equipped':selected.owned?'Collection':'Preview')}
      onClose={close} footer={<>
        {error && <p className={s.warn} role="alert">{error}</p>}
        {notice && <p className={s.notice} role="status">{notice}</p>}
        {!selected.owned && state.wins<victoryGoal(selected)?
          <Link className={s.secondary} to="/arena?mode=raid">Enter boss raids<ChevronRight size={16}/></Link>:
          !selected.owned && (lock || need)?<p className={s.warn}>{!lock && selected.tokens>state.tokens && <TokenIcon/>} {lock||'Still needed · '+need}</p>:
          <button className={s.action} disabled={saving} onClick={()=>void change(selected)}>
            {saving?'Confirming…':selected.owned?selected.worn?'Unequip':'Equip':selected.tokens?
              <>Buy · <Rewards value={selected}/></>:(selected.iron?'Craft · ':selected.gold?'Buy · ':'Claim · ')+cost(selected)}
          </button>}
      </>}>
      <div className={s.list}>
        {personal?<Loadout items={[...worn.filter(i=>i.slot!==selected.slot),selected]}/>:
          <div className={s.preview}><ItemArt piece={selected}/></div>}
        {replaced && <p>Equipping {selected.label} returns {replaced.label} to your backpack.</p>}
        {replaced && (!!selected.bonus||!!replaced.bonus) && <div className={s.compare}>
          <span>Current<b>{perk(replaced)}</b></span><ChevronRight size={18}/><span>Preview<b>{perk(selected)}</b></span>
        </div>}
        <Provenance piece={selected}/>
        {!selected.owned && selected.iron>0 && <div className={s.steps}>
          <div data-done={state.wins>=victoryGoal(selected)}><b>Winning weeks</b><span>{Math.min(state.wins,victoryGoal(selected))} / {victoryGoal(selected)}</span></div>
          <div data-done={state.iron>=selected.iron}><b>Iron fragments</b><span>{state.iron} / {selected.iron}</span></div>
          <div data-done={state.gold>=selected.gold}><b>Gold</b><span>{state.gold} / {selected.gold}</span></div>
        </div>}
        {!selected.owned && !selected.iron && <p>{selected.tokens?<Rewards value={selected}/>:cost(selected)}{!lock && !need && selected.gold>0?' · '+(state.gold-selected.gold)+' Gold remaining after purchase':''}</p>}
        {selected.mastery && <Evolution item={selected}/>}
      </div>
    </Popup>}
  </>;
}
