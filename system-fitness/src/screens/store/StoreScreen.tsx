import { ItemArt as ForgeArt } from '../../components/HunterKit';
import fs from './ForgeScreen.module.css';
import { EquipmentInventory } from './ForgeScreen';
import { MessageBody } from '../../components/Stickers';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Hub, Subpage } from '../../components/Hub/Hub';
import { Frame, Gem, Type, Mountain, UserRound, LayoutGrid, Backpack, Coins, Smile, LockKeyhole, Check, Sparkles } from 'lucide-react';
import { portraits,isSet,setArt,variantFor,variants,type Variant } from '../../lib/hunterArt';
import { restartDemo, savePreferences, setHunterArt } from '../../services/arena';
import { useRecord } from '../arena/useRecord';
import { Popup } from '../../components/Popup/Popup';
import controls from '../../components/Popup/Controls.module.css';
import { HunterBanner } from '../profile/HunterBanner';
import { RANK_TITLES } from '../../services/supabaseProgression';
import { PREMIUM_STORE_COSMETICS, PREMIUM_STORE_EMOTES, shopImage, isEmote, outfitWith, type PremiumStoreListing as StoreItem } from '../../lib/premiumCatalog';
import type { PremiumState } from '../../domain/types';
import { readDisplayName, readProgression } from '../../services/sessionPersistence';
import { readSupabaseStoreState } from '../../services/supabaseStore';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './StoreScreen.module.css';

type StoreTab = 'cosmetics' | 'emotes' | 'inventory';

const filters = [
  ['all','All',LayoutGrid],['frame','Frame',Frame],['sigil','Sigil',Gem],
  ['name','Name',Type],['bg','Background',Mountain],['portrait','Profile',UserRound],['em','Emote',Smile],
] as const;

function ItemArt({item,name}: {item:StoreItem;name:string}) {
  const id=item.id;
  const slot=id.split('-')[0];
  return <span className={styles.art} data-slot={slot} data-item={item.id} aria-hidden="true">
    {isSet(id) ? variants.map(v=><img key={v} src={portraits[setArt(id,v)]} alt="" decoding="async"/>)
      :<img src={shopImage(item.id)} alt="" decoding="async" />}
    {slot==='name' && <strong data-effect={id}>{name}</strong>}
  </span>;
}

export function MyGearScreen(){
  return <Subpage title="My gear" back="/profile"><StoreContent personal/></Subpage>;
}

export function StoreScreen(){
  return <Hub><StoreContent personal={false}/></Hub>;
}

function StoreContent({personal}:{personal:boolean}) {
  const user = useAuthStore(state=>state.currentUser);
  const currentUserId = user?.id ?? 'guest';
  const {rank,equippedTitleModifier} = readProgression();
  const name = readDisplayName() ?? (user?.name || 'Hunter');
  const title = [equippedTitleModifier,RANK_TITLES[rank]].filter(Boolean).join(' ');
  const [params, setParams] = useSearchParams();
  const requested = personal?'inventory':params.get('tab');
  const tab: StoreTab = requested === 'emotes' || requested === 'inventory' ? requested : 'cosmetics';
  const [selected, setSelected] = useState<StoreItem | null>(()=>
    personal ? null : PREMIUM_STORE_COSMETICS.find(item=>isSet(item.id)&&item.id===params.get('portrait'))??null);
  const [variant,setVariant]=useState<Variant>(()=>params.get('variant')==='female'?'female':
    params.get('variant')==='male'?'male':variantFor(undefined,user?.sex));
  const [purchasePendingId, setPurchasePendingId] = useState<string | null>(null);
  const [storeMessage, setStoreMessage] = useState('');
  const [storeState, setStoreState] = useState<{coins:number}>(() => {
    const progression = readProgression();
    return {
      coins: progression.coins ?? 0,
    };
  });
  const [premiumState, setPremiumState] = useState<PremiumState>({
    activePlanId: null,
    ownedItemIds: [],
  });
  const coins = storeState.coins ?? 0;
  const {record,error:recordError,reload}=useRecord();
  const outfit=record?.outfit.filter(id=>!isEmote(id))??[];
  const equipment=tab==='inventory' && !params.has('filter');
  function openChat(){
    setSelected(null);
    window.dispatchEvent(new Event('sysfit:chat'));
  }
  const equippedItem=(id:string)=>isSet(id)? record?.art?.startsWith(id+'-')===true:outfit.includes(id);
  function previewItem(item:StoreItem) {
    setVariant(variantFor(record?.art,user?.sex));
    setSelected(item);
  }
  async function wear(id:string) {
    if(isEmote(id))return;
    if (isSet(id)) {
      setPurchasePendingId(id);
      const choice=setArt(id,variant);
      const remove=record?.art===choice;
      try {
        await setHunterArt(currentUserId,remove?`auto-${variant}`:choice);
        setSelected(null);
        setStoreMessage(remove?'Banner now follows your rank.':'Hunter banner equipped.');
        reload();
      } catch {setStoreMessage('Unable to update your banner.');setSelected(null);}
      finally {setPurchasePendingId(null);}
      return;
    }
    setPurchasePendingId(id);
    const next=outfitWith(outfit,id,outfit.includes(id));
    try {
      await savePreferences({outfit:next});
      setSelected(null);
      setStoreMessage('Profile updated.');
      reload();
    } catch {setSelected(null);setStoreMessage('Unable to update profile.');}
    finally {setPurchasePendingId(null);}
  }
  const ownedPremium = new Set<string>(premiumState.ownedItemIds ?? []);

  const collection=record?.stats?.collection;
  const items = tab === 'inventory' ? [...PREMIUM_STORE_COSMETICS,...(personal?[]:PREMIUM_STORE_EMOTES)]
    .filter(item=>ownedPremium.has(item.id))
    .sort((a,b)=>Number(equippedItem(b.id))-Number(equippedItem(a.id)))
    : tab==='cosmetics'?PREMIUM_STORE_COSMETICS:PREMIUM_STORE_EMOTES;
  const categories=filters.filter(([slot])=>slot!=='em'||(!personal && tab==='inventory'));
  const filter=tab==='emotes'?'all':categories.find(([slot])=>slot===params.get('filter'))?.[0]??'all';
  const catalog=filter==='all'?items:items.filter(item=>item.id.startsWith(filter+'-'));

  useEffect(() => {
    let cancelled = false;

    async function loadStoreState() {
      try {
        const [nextState, nextPremiumState] = await Promise.all([
          readSupabaseStoreState(currentUserId),
          services.premium.getPremiumState(currentUserId),
        ]);
        if (!cancelled) {
          setStoreState(nextState);
          setPremiumState(nextPremiumState);
        }
      } catch (error) {
        if (!cancelled) {
          setStoreMessage(error instanceof Error ? error.message : 'Unable to refresh store state.');
        }
      }
    }

    void loadStoreState();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  async function handleBuy(itemId: string) {
    setPurchasePendingId(itemId);
    setStoreMessage('');
    try {
      await services.premium.purchaseCosmetic(itemId);
      const [nextState, nextPremiumState] = await Promise.all([
        readSupabaseStoreState(currentUserId),
        services.premium.getPremiumState(currentUserId),
      ]);
      setStoreState(nextState);
      setPremiumState(nextPremiumState);
      if (!isSet(itemId)) setSelected(null);
      setStoreMessage(isEmote(itemId)?(rank==='E'?'Emote unlocked. Chat opens at Rank D.':'Emote unlocked. Select it in chat.') : isSet(itemId)?'Both portraits unlocked.':'Purchased. Equip it to update your profile.');
    } catch (error) {
      setSelected(null);
      setStoreMessage(error instanceof Error ? error.message : 'Purchase failed.');
    } finally {
      setPurchasePendingId(null);
    }
  }

  const pending=purchasePendingId!==null;
  function locked(item:StoreItem) {
    if (ownedPremium.has(item.id)) return false;
    if (item.id==='em-ranked') return !record?.stats?.promotions.length;
    return item.id==='em-monarch' && (record?.stats?.clears??0)<10;
  }
  const chatOnly=selected && isEmote(selected.id);
  const previewOwned = selected && ownedPremium.has(selected.id);
  const previewArt=selected && isSet(selected.id)?setArt(selected.id,variant):undefined;
  const previewEquipped = selected && (previewArt ? record?.art===previewArt:outfit.includes(selected.id));

  return (
      <div className={styles.screen}>
        <div className={styles.header}>
          {!personal && <>
          <div className={styles.headerRow}>
            <h1 className={styles.heading}>Hunter store</h1>
            <div className={styles.coinBadge}>
              <Coins size={17} color="var(--amber)" aria-hidden/>
              <span className={styles.coinValue}>{coins}</span>
              <span className={styles.coinLabel}>GOLD</span>
            </div>
          </div>
          {tab!=='inventory' && <>
          <Link className={fs.portal} to="/store/forge?tab=gear">
            <span><strong>Hunter forge</strong><small>Gear · Companions · Crafting · Wallet</small></span>
            <span aria-hidden="true">{[24,30].map(n=><ForgeArt key={n} piece={{art:n}}/>)}</span>
          </Link>
          <p className={styles.intro}>{tab==='emotes'?(rank==='E'?'Chat emotes unlock for use at Rank D.':'Send owned emotes in clan, friend and public chats.'):<>
            Tap an item to preview it on your <Link to="/profile">hunter card</Link>.</>}</p>
          </>}
          <div className={styles.tabs}>
            {(['cosmetics', 'emotes','inventory'] as StoreTab[]).map((nextTab) => {
              const Icon = nextTab==='cosmetics'?Sparkles:nextTab==='inventory'?Backpack:Smile;
              return (
                <button
                  key={nextTab}
                  aria-pressed={tab === nextTab}
                  className={styles.tabBtn}
                  onClick={() => {
                    setParams({ tab: nextTab }, { replace: true });
                    setSelected(null);setStoreMessage('');
                  }}
                >
                  <Icon size={17} aria-hidden/>
                  {nextTab.charAt(0).toUpperCase() + nextTab.slice(1)}
                </button>
              );
            })}
          </div>
          </>}
          {tab==='inventory' && <div className={styles.inventoryTabs} role="group" aria-label="Inventory">
            <button aria-pressed={equipment} onClick={()=>{setParams(personal?{}:{tab},{replace:true});setStoreMessage('');}}>Equipment</button>
            <button aria-pressed={!equipment} onClick={()=>{setParams({tab,filter:'all'},{replace:true});setStoreMessage('');}}>{personal?'Cosmetics':'Cosmetics & emotes'}</button>
          </div>}
          {!equipment && recordError && <button className={styles.equip} onClick={reload}>Couldn’t load hunter card. Retry</button>}
          {!equipment && record?.legacy && <p>{restartDemo}</p>}
          {!equipment && storeMessage && <p className={styles.sysTag} role="status">{storeMessage}</p>}
        </div>
        {equipment?<div className={styles.equipment}><EquipmentInventory/></div>:<>
        {tab==='inventory' && <>
          <h2>Owned items · {items.length}</h2>
          {!items.length && <p className={styles.note}>{personal?'Your purchased cosmetics will appear here.':'Your purchased cosmetics and emotes will appear here.'}</p>}
        </>}
        {tab!=='emotes' && <div className={styles.filters} role="group" aria-label="Filter cosmetics">
          {categories.map(([slot,label,Icon])=>
            <button key={slot} type="button" aria-pressed={filter===slot}
              onClick={()=>setParams({tab,filter:slot},{replace:true})}>
              <Icon aria-hidden size={15}/>{label}
            </button>)}
        </div>}
        {!!items.length && !catalog.length && <p className={styles.note} role="status">
          No items owned in this category. <Link to={filter==='em'?'/store?tab=emotes':'/store?filter='+filter}>Browse store</Link>
        </p>}
        <div className={styles.catalogGrid}>
          {catalog.map(item => {
            const owned=ownedPremium.has(item.id);
            const equipped=equippedItem(item.id);
            const restricted=locked(item);
            const affordable=coins>=item.priceCoins;
            return <article key={item.id} className={styles.storeCard} data-rarity={item.rarity}
              data-rare-emote={item.rarity==='rare' && item.id.startsWith('em-')?item.id:undefined}
              style={{'--accent':item.col} as CSSProperties}>
              <button type="button" className={styles.preview} aria-haspopup="dialog" aria-label={'Preview '+item.name}
                onClick={()=>previewItem(item)}>
                <ItemArt item={item} name={name} />
                <span className={styles.meta}>
                  <span className={styles.tier}>{item.rarity==='rare' && item.id.startsWith('em-') && <Gem size={12} aria-hidden/>}{item.rarity}</span>
                  {restricted ? <LockKeyhole size={14} aria-label="Locked"/> :
                    owned ? <span className={styles.owned}><Check size={14} />{equipped?'On':'Owned'}</span> :
                    <span className={styles.category}>{item.cat}</span>}
                </span>
                <span className={styles.itemName}>{item.name}</span>
              </button>
              <div className={styles.cardFooter}>
                {owned && isEmote(item.id)?<button className={styles.equip} disabled={pending}
                    onClick={()=>rank==='E'?previewItem(item):openChat()}>{rank==='E'?'Preview':'Open chat'}</button>:
                  owned ? <button className={styles.equip} disabled={!record || record.legacy || pending}
                    onClick={()=>isSet(item.id)?previewItem(item):void wear(item.id)}>{isSet(item.id)?'Choose':equipped?'Remove':'Equip'}</button> : <>
                  <span className={styles.price}><Coins size={15} aria-hidden />{item.priceCoins}</span>
                  <button className={styles.buy} disabled={pending} onClick={()=>previewItem(item)}
                    aria-haspopup="dialog">{restricted || !affordable?'View':'BUY'}</button>
                </>}
              </div>
            </article>;
          })}
        </div>
        </>}
      {selected && <Popup title={selected.name} eyebrow={selected.rarity+' · '+selected.cat}
        onClose={()=>setSelected(null)} footer={
          previewOwned && chatOnly ? <button className={controls.primary} onClick={()=>rank==='E'?setSelected(null):openChat()}>
            {rank==='E'?'Done':'Open chat'}</button> :
          previewOwned ? <button className={controls.primary} disabled={pending || !record || record.legacy}
            onClick={()=>void wear(selected.id)}>{previewArt?(previewEquipped?'Follow my rank':'Equip banner'):previewEquipped?'Remove':'Equip'}</button> :
          <div className={styles.confirm}>
            <span className={styles.price}><Coins size={18}/>{selected.priceCoins} Gold</span>
            {locked(selected) ? <span className={styles.lock}><LockKeyhole size={15}/>Locked</span> :
            selected.priceCoins>coins ? <span className={styles.lock}>Need {selected.priceCoins-coins} more</span> :
            <button className={controls.primary} disabled={pending || !record || record.legacy}
              onClick={()=>void handleBuy(selected.id)}>{pending?'Buying…':'CONFIRM'}</button>}
          </div>
        }>
        <div className={styles.detail}>
          {chatOnly?<div className={styles.chatPreview} style={{'--accent':selected.col} as CSSProperties}>
            <div><small>Chat preview</small><MessageBody text={':'+selected.id+':'}/></div>
            <p>{rank==='E'?'Chat opens at Rank D.':'Select this emote in chat, then tap Send.'}</p>
          </div>:<HunterBanner preview pins={collection?.pins} name={name} title={title} art={previewArt??record?.art} icon={record?.icon} outfit={previewArt?outfit:outfitWith(outfit,selected.id)}/>}
          {previewArt && <div className={styles.tabs} aria-label="Portrait preview">
            {variants.map(v=><button className={styles.tabBtn} key={v} aria-pressed={variant===v} onClick={()=>setVariant(v)}>
              {v==='male'?'Male':'Female'}</button>)}
          </div>}
          <div className={styles.caption} style={{'--accent':selected.col} as CSSProperties}>
            {selected.cat==='Sigil' &&
              <ItemArt item={selected} name={name}/>}
            <p className={controls.description}>{selected.desc}</p>
          </div>
          {!previewOwned && !locked(selected) && coins>=selected.priceCoins &&
            <p className={styles.balance}>Balance after purchase · {coins-selected.priceCoins} Gold</p>}
        </div>
      </Popup>}
      </div>
  );
}
