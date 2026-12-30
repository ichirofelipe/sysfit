import type { Rank } from '../domain/types';
import { getSupabaseBrowserClient } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';

export type Piece = {
  rarity?:'Uncommon'|'Rare'|'Epic'|'Legendary'|null; bonus?:number;
  item:string; label:string; art:number; slot:'Companion'|'Head'|'Weapon'|'Back'|'Aura'|'Armor';
  acquired:string|null; juvenile:string|null; awakened:string|null; ascended:string|null;
  required_wins?:number; mastery:string|null; required_rank:Rank; tokens:number; iron:number;
};
export type Item = Piece & {gold:number; owned:boolean; worn:boolean; sessions:number; clears:number};
export type Forge = {gold:number; tokens:number; iron:number; rank:Rank; wins:number; items:Item[]};
export type Entry = {
  id:number; reason:string; recorded_at:string; gold:number; tokens:number; iron:number;
  balance:number; token_balance:number; iron_balance:number;
};
type Command='view'|'equip'|'remove'|'buy';

async function request<T>(owner:string, payload:Record<string,unknown>):Promise<T>{
  const {data,error}=await getSupabaseBrowserClient().rpc('forge_hub',{payload:{...payload,owner}});
  if(useAuthStore.getState().currentUser?.id!==owner)throw new Error('Account changed. Reopen the forge.');
  if(error || !data){
    const message=error?.message??'Unable to confirm this change.';
    if(/forge_hub|unavailable in the local demo/.test(message))throw new Error('The forge needs the latest database update.');
    throw new Error(message);
  }
  return data as T;
}
export const forge=(owner:string,action:Command='view',item?:string)=>request<Forge>(owner,{action,item});
export const ownership=(owner:string,item:string)=>request<{percent:number|null}>(owner,{action:'rarity',item});
export const historyPage=(owner:string,before?:number)=>request<Entry[]>(owner,{action:'history',before});

export function evolution(i:Piece){
  return i.ascended?'Ascended':i.awakened?'Awakened':i.juvenile?'Juvenile':'Hatchling';
}
// Public kit snapshots omit the catalog's crafting rules. New Forge responses include them.
const victoryGoals:Record<string,number>={helm:1,plate:2,blade:3,sentinel:10};
export function victoryGoal(i:Piece){
  return i.required_wins??victoryGoals[i.item]??0;
}
export function requirement(i:Item,v:Forge){
  if(i.owned)return '';
  const ranks=['E','D','C','B','A','S','SS','SSS','Monarch'];
  if(ranks.indexOf(v.rank)<ranks.indexOf(i.required_rank))return 'Reach Rank '+i.required_rank;
  const wins=victoryGoal(i);
  if(v.wins<wins)return v.wins+' / '+wins+(wins===1?' weekly win':' weekly wins');
  if(i.item==='aura'){
    const pieces=v.items.filter(x=>x.iron>0 && x.owned).length;
    if(pieces<3)return `${pieces} / 3 Warden pieces`;
  }
  return '';
}
export function cost(i:Item){
  return [i.gold && i.gold+' Gold',i.tokens && i.tokens+' Tokens',i.iron && i.iron+' Iron'].filter(Boolean).join(' · ')||'Earned reward';
}
export function shortfall(i:Item,v:Forge){
  return [i.gold>v.gold && (i.gold-v.gold)+' Gold',i.tokens>v.tokens && (i.tokens-v.tokens)+' Tokens',
    i.iron>v.iron && (i.iron-v.iron)+' Iron'].filter(Boolean).join(' · ');
}
export function origin(i:Piece){
  if(i.item==='sentinel')return 'Win 10 weekly clan raids as a contributor.';
  if(i.item==='aura')return 'Craft the Warden Helmet, Armor and Greatsword.';
  if(i.iron){
    const goal=victoryGoal(i);
    return 'Craft with Gold and Iron after contributing to '+goal+' weekly clan '+(goal===1?'victory.':'victories.');
  }
  return (i.required_rank==='E'?'Available from Rank E':'Unlock at Rank '+i.required_rank)+(i.tokens?' · Requires Hunter Tokens.':'.');
}
