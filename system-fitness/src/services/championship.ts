import { getSupabaseBrowserClient } from '../lib/supabase';
import type { Move } from '../lib/trials';

export const events = {
  strength:{name:'Strength',move:'push',objective:'Most push-ups in 60s',unit:'reps'},
  endurance:{name:'Endurance',move:'plank',objective:'Longest forearm plank',unit:'sec'},
  speed:{name:'Speed',move:'squat',objective:'Most squats in 60s',unit:'reps'},
  survival:{name:'Survival',move:'squat',objective:'Most complete rounds',unit:'rounds'},
} as const;
export type Sport=keyof typeof events;
export type Category=Sport|'overall';
export const sports=Object.keys(events) as Sport[];
export const categories:Category[]=['overall',...sports];
export const title=(key:Category)=>key==='overall'?'Overall':events[key].name;
export const unit=(key:Category)=>key==='overall'?'pts':events[key].unit;
export type Standing={event:Category;me:boolean;name:string;place:number;score:number};
export type Active={event:Sport;nonce:string;ready:string|null;expires:string;score:number;leg:number;round:number;goal:number;move:Move};
export type Competition={
  season:string;division:string;shared:boolean;now:string;attempts:Partial<Record<Sport,number>>;
  best:Partial<Record<Category,number>>;active:Active|null;boardMonth:string;boardDivision:string;
  rows:Standing[];months:string[];outcome:{event:Sport;score:number;passed:boolean;result:number}|null;
};
export type Stage={kind:Sport;move:Move;goal?:number;nonce?:string;season:string};
export function stageFor(kind:Sport,data:Competition):Stage {
  const active=data.active;
  return {kind,move:active?.move??events[kind].move,nonce:active?.nonce,season:data.season,
    goal:kind==='survival'?active?.goal??5:undefined};
}
export async function championship<T=Competition>(owner:string,action:'view'|'begin'|'continue'|'checkpoint'|'submit'|'stop',params:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await getSupabaseBrowserClient().rpc('championship',{payload:{owner,action,...params}});
  if(error?.code==='PGRST202')throw new Error('Install the Phase 74 database update to enter Championships.');
  if(error||!data)throw new Error(error?.message??'Championships unavailable.');
  return data as T;
}
