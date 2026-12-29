import { X } from 'lucide-react';
import { useEffect,useState,type ReactNode } from 'react';
import { PREMIUM_STORE_EMOTES,findSticker,shopImage } from '../lib/premiumCatalog';
import { readSupabasePremiumState } from '../services/supabasePremium';
import { useAuthStore } from '../stores/useAuthStore';

export function StickerDraft({text,clear,disabled,children}:{
  text:string; clear:()=>void; disabled:boolean; children:ReactNode;
}) {
  const sticker=findSticker(text);
  if(!sticker)return children;
  return <div style={{display:'flex',flex:1,minWidth:0,alignItems:'center',gap:8}}>
    <img src={shopImage(sticker.id)} width="48" height="48" alt=""/>
    <span role="status" style={{flex:1,fontSize:13,color:'#c7e7ff'}}>{sticker.name}</span>
    <button type="button" aria-label="Remove sticker" onClick={clear} disabled={disabled}
      style={{display:'grid',placeItems:'center',width:42,height:42,background:'#162a46',color:'#d0eaff',border:0,borderRadius:12}}>
      <X size={18}/>
    </button>
  </div>;
}

export function MessageBody({text}:{text:string}){
  const sticker=findSticker(text);
  return sticker?<img src={shopImage(sticker.id)} width="86" height="86" alt={sticker.name}
    style={sticker.rarity==='rare'?{filter:`drop-shadow(0 0 6px ${sticker.col}88)`}:undefined}/>:<>{text}</>;
}

export function Stickers({choose,disabled}:{choose:(value:string)=>void;disabled:boolean}){
  const user=useAuthStore(s=>s.currentUser?.id);
  const [inventory,setInventory]=useState<{owner:string;items:string[]}>();
  useEffect(()=>{
    if(!user)return;
    let live=true;
    void readSupabasePremiumState(user).then(state=>{if(live)setInventory({owner:user,items:state.ownedItemIds});}).catch(()=>{});
    return ()=>{live=false;};
  },[user]);
  const owned=PREMIUM_STORE_EMOTES.filter(e=>inventory && inventory.owner===user && inventory.items.includes(e.id));
  if(disabled || !owned.length)return null;
  return <div role="group" aria-label="Owned emotes" style={{display:'flex',overflowX:'auto',gap:5,flexShrink:0}}>
    {owned.map(e=><button type="button" key={e.id} onClick={()=>choose(':'+e.id+':')}
      aria-label={'Select '+e.name} style={{background:'#102342',border:'1px solid #2a4564',borderRadius:9,padding:2,flexShrink:0}}>
      <img src={shopImage(e.id)} width="40" height="40" alt=""/>
    </button>)}
  </div>;
}
