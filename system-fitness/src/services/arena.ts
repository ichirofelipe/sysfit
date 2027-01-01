import { getSupabaseBrowserClient, localDemo } from '../lib/supabase';
import { practiceDates, type MovementRecords } from '../lib/examProgress';
import type { HunterArt, ArtChoice, IconChoice } from '../lib/hunterArt';
import type { Frame, Mode, Move, Run } from '../lib/trials';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

export interface Standing { division:string; place:number; weekly?:number; emblem?:number; sigil?:string; name:string; clan:string|null; clears:number; rank:string|null; me:boolean }
export const defaultDays = [1,2,4,5,6];

async function call<T>(fn:string, args:Record<string,unknown> = {}) {
  const { data,error }=await getSupabaseBrowserClient().rpc(fn,args);
  if (error) throw new Error(error.message);
  return data as T;
}
export const startBenchmark=(move:Move)=>call<string>('start_benchmark',{move});
export const submitBenchmark=(id:string,frames:Frame[])=>call<number>('submit_benchmark',{payload:{id,frames}});
export const startTrial=(kind:Mode)=>call<Run>('start_arena',{kind});
export async function interruptTrial(run_id:string,userId:string) {
  await call<void>('interrupt_arena',{run_id});
  await syncSupabasePlayerCompatibilityState(userId);
}
export const confirmPresence=(id:string,samples:number[][][])=>call<boolean>('confirm_presence',{payload:{id,samples}});
export const prepareStage=(id:string,stage:number)=>call<boolean>('prepare_arena_stage',{payload:{id,stage}});
export const submitStage=(id:string,stage:number,frames:Frame[])=>
  call<Run>('submit_arena_stage',{payload:{id,stage,frames}});
export const savePreferences=(payload:{days?:number[];publish?:boolean;outfit?:string[]})=>call('save_training_preferences',{payload});
export const loadStandings=()=>call<Standing[]>('arena_board');

export interface Collection {
  pins:string[]; earned:string[]; banked:boolean; prestige:number; sprint:number; sprintOpen:boolean;
  history:{season:string;division:string;clears:number}[];
}
export const pinTrophies=(items:string[])=>call<void>('pin_trophies',{payload:{items}});
export interface Journal {
  goldLeft?:{recall:number;gates:number};
  kit?:import('./forge').Piece[];
  collection?:Collection;
  records?:MovementRecords;
  recent:Run[]; latest:Run[]; promotions:string[]; clears:number; weekly:number;
  best:Partial<Record<Move,number>>; practiced:Partial<Record<Move,string>>;
  season:string; seasonPoints:number; seasonClears:number; medals:string[]; raidWins:number; survivalBest:number;
  daily:number; dailyBest:number; raidDamage:number; collectibles:Record<number,number>;
  seasonRecord:{division:string|null;podiums:{month:string;division:string;place:number;clears:number}[];
    champions:{titles?:number;month:string;division:string;name:string;clears:number}[]};
  raid:{log:{date:string;phase:number|null}[];clan:string|null;damage:number;mine:number;hunters:number};
}
export const earlierAttempts=(last:Run)=>call<Run[]>('attempt_page',{cursor_key:{id:last.id,finished_at:last.finished_at}});
async function fetchRecord(userId:string) {
  const db=getSupabaseBrowserClient();
  const [journal,prefs]=await Promise.all([
    db.rpc('arena_journal'),
    db.from('training_preferences').select('*').eq('user_id',userId).maybeSingle(),
  ]);
  const legacy=localDemo && /unavailable in the local demo/.test(journal.error?.message??'');
  if(!legacy && (journal.error || prefs.error || !journal.data)) throw new Error('Could not load Arena history. Check your connection and database version.');
  const stats:Journal|undefined=journal.data??undefined;
  return {legacy,stats,showcase:!!prefs.data?.showcase,practiced:practiceDates(stats?.latest??[],stats?.records,stats?.practiced),art:demoArt(userId) ?? ((prefs.data?.hunter_art??undefined) as ArtChoice|undefined),
    icon:(prefs.data?.hunter_icon??undefined) as IconChoice|undefined,
    runs:stats?.latest??[],days:(prefs.data?.weekdays ?? defaultDays) as number[],
    outfit:(prefs.data?.outfit??[]) as string[],publish:!!prefs.data?.show_results};
}

// The home screen, daily and weekly panels mount together.
const pending=new Map<string, ReturnType<typeof fetchRecord>>();
export function loadRecord(userId:string) {
  const existing=pending.get(userId);
  if(existing)return existing;
  const request=fetchRecord(userId).finally(()=>pending.delete(userId));
  pending.set(userId,request);
  return request;
}
export const restartDemo='Restart npm run demo to load the latest Arena database. This resets demo progress.';

export type Duel = { state:'waiting'; until:string; code:string } |
  { state:'scheduled'|'active'|'finished'; startsAt:string; sharedResets:boolean;
    slots:{date:string;mine:boolean;theirs:boolean}[];dailyDone:boolean; weeklyDone:boolean; weeklyAt:string; weeklyOpen:boolean; nextReset:string; until:string; opponent:string; mine:number; theirs:number };
export type RivalHub={
  tier?:import('../domain/types').Rank;
  rating:number;ranked:boolean;expires:string|null;rematch:string|null;match:Duel|null;
  history:{id:string;name:string;mine:number;theirs:number;delta:number;ends_at:string;ranked:boolean;meetings:number;wins:number;losses:number;requested:boolean}[];
};
export const rivals=(action:'list'|'queue'|'leave'|'rematch'='list',code?:string)=>
  call<RivalHub>('rival_hub',{payload:{action,code}});

export const duel=(action:'list'|'create'|'cancel'|'join',code?:string)=>
  call<Duel|null>('arena_duel',{payload:{action,code}});

export type { HunterArt } from '../lib/hunterArt';
// A running in-memory demo can still have the previous database schema after a UI hot reload.
function demoArt(userId:string):HunterArt|undefined {
  if (!localDemo) return;
  try {
    const saved=localStorage.getItem('sysfit:demo-art:'+userId);
    if(saved==='male' || saved==='female' || saved==='silver' || saved==='ember') return saved;
  } catch { /* Storage is optional. */ }
}
export async function setHunterArt(userId:string,art:ArtChoice) {
  try { await call('set_hunter_art',{art}); if(localDemo)localStorage.removeItem('sysfit:demo-art:'+userId); }
  catch (error) {
    if (art.includes('-') || !localDemo || !(error instanceof Error) || !/unavailable in the local demo|Unknown hunter artwork/.test(error.message)) throw error;
    localStorage.setItem('sysfit:demo-art:'+userId,art);
  }
}

export const setHunterIcon=(art:IconChoice)=>call<void>('set_hunter_icon',{art});
