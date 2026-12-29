import type { Cursor } from '../../services/supabaseFeed';
import { getSupabaseBrowserClient } from '../../lib/supabase';

export interface Workout {
  id: string;
  created_at: string;
  mission_title: string;
  awarded_xp: number;
  elapsed_seconds: number;
  blocks_done: number;
  total_blocks: number;
  completed?: boolean;
  arena_mode?: string | null;
  blocks: {name:string;target:string;sets:number;amounts:number[]|null;weights?:(number|null)[]|null;done:boolean}[];
}

export function shiftDay(key: string, days: number) {
  return new Date(Date.parse(key) + days * 86400000).toISOString().slice(0,10);
}

export function calendarDays(month: string) {
  const date = new Date(month + '-01');
  const first = (date.getUTCDay() + 6) % 7;
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return Array.from({ length: date.getUTCDate() }, (_, i) => ({
    key: month + '-' + String(i + 1).padStart(2, '0'), column: i === 0 ? first + 1 : undefined,
  }));
}

export type ActivityDays = Record<string,{sessions:number;completed:number;xp:number;seconds:number}>;
export type ActivityMonth = {first:string|null;days:ActivityDays};

export async function loadMonth(month:string) {
  const {data,error}=await getSupabaseBrowserClient().rpc('training_month',{period:month+'-01'});
  if(error || !data)throw new Error('Could not load training history.');
  return data as ActivityMonth;
}

export async function loadDay(day:string,cursor?:Cursor){
  const {data,error}=await getSupabaseBrowserClient().rpc('training_day',{payload:{day,...cursor}});
  if(error)throw error;
  const rows=(data??[]) as Workout[];
  const last=rows[9];
  return {items:rows.slice(0,10),next:rows.length>10?{id:last.id,created_at:last.created_at}:undefined};
}

export function setLog(block:Workout['blocks'][number]){
  if(!block.amounts)return 'Set measurements unavailable';
  if(!block.amounts.length)return 'No sets logged';
  const count=/^\d+$/.test(block.target);
  return block.amounts.map((amount,i)=>{
    const kg=block.weights?.[i];
    return amount+(count?(amount===1?' rep':' reps'):'s')+(kg==null?'':kg===0?' BW':' @ '+kg+' kg');
  }).join(' · ');
}
