import { returnTraining } from './returnTraining';
import type { FatigueRepository } from '../domain/contracts';
import type {
  FatigueDetail,
  FatigueSnapshot,
  InjuryArea,
  MovementRestriction,
  RestType,
  ReturnProtocol,
} from '../domain/types';
import { applyPassiveFatigueRecovery } from '../lib/fatigueRecovery';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { getLocalMissionDayKey, logSleep } from './sessionPersistence';
import { mockFatigueRepository } from './mockFatigue';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

const MOCK_DELAY = 300;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type FatigueStateRow = {
  fatigue_value: number;
  fatigue_state: FatigueSnapshot['state'];
  recovery_speed: FatigueSnapshot['recoverySpeed'];
  last_session_at: string | null;
  last_sleep_hours: number | null;
  last_sleep_quality: string | null;
  updated_at: string;
};


export type RecoveryEntry={choice:string;reduction:number};
export type RecoveryToday=Partial<Record<'rest'|'sleep',RecoveryEntry>>;
export async function recoveryToday():Promise<RecoveryToday>{
  const {data,error}=await getSupabaseBrowserClient().rpc('recovery_today');
  if(error)throw new Error(error.message);
  return data;
}

async function saveRecovery(userId:string,kind:'rest'|'sleep',choice:string,day:string){
  const {error}=await getSupabaseBrowserClient().rpc('log_recovery',{payload:{kind,choice,day}});
  if(error)throw new Error(error.message);
  await syncSupabasePlayerCompatibilityState(userId);
}

export async function logSupabaseSleepSession(userId:string,hoursSlept:number,day=getLocalMissionDayKey()){
  if(!isSupabaseConfigured() || userId==='guest')return logSleep(hoursSlept);
  await saveRecovery(userId,'sleep',String(hoursSlept),day);
}

async function fetchFatigue(userId:string){
  const {data,error}=await getSupabaseBrowserClient().from('fatigue_state')
    .select('fatigue_value,fatigue_state,recovery_speed,last_session_at,last_sleep_hours,last_sleep_quality,updated_at')
    .eq('user_id',userId).single<FatigueStateRow>();
  if(error||!data)throw new Error('Could not load fatigue.');
  return data;
}

export const supabaseFatigueRepository: FatigueRepository = {
  async getFatigueDetail(userId:string):Promise<FatigueDetail>{
    if(!isSupabaseConfigured() || !userId || userId==='guest')return mockFatigueRepository.getFatigueDetail(userId);
    const today=getLocalMissionDayKey();
    const [fatigue,history]=await Promise.all([fetchFatigue(userId),getSupabaseBrowserClient().rpc('training_month',{period:today})]);
    if(history.error)throw new Error('Could not load activity.');
    const recovered=applyPassiveFatigueRecovery(fatigue);
    const days=Array.from({length:7},(_,i)=>{
      const date=new Date(Date.parse(today)+(i-6)*86400000);
      const entry=history.data.days[date.toISOString().slice(0,10)];
      return {
        day:date.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'}),
        completed:entry?.completed??0,seconds:entry?.seconds??0,
      };
    });
    const penalty=recovered.fatigue_value>75?50:recovered.fatigue_value>50?25:0;
    return {
      state:recovered.fatigue_state,value:recovered.fatigue_value,recoverySpeed:recovered.recovery_speed,lastUpdated:recovered.updated_at,
      drivers:[
        {label:'Completed workouts',status:String(days.reduce((n,d)=>n+d.completed,0)),statusColor:'green'},
        {label:'Training time',status:Math.round(days.reduce((n,d)=>n+d.seconds,0)/60)+' min',statusColor:'green'},
      ],
      effects:[penalty?'Training XP reduced by '+penalty+'%':'Full training XP'],
      weeklyHistory:days.map(d=>({day:d.day,level:Math.round(d.seconds/60),color:'#45cdff'})),
    };
  },

  async logRestDay(userId:string,restType:RestType,day=getLocalMissionDayKey()){
    if(!isSupabaseConfigured() || !userId || userId==='guest')return mockFatigueRepository.logRestDay(userId,restType);
    await saveRecovery(userId,'rest',restType,day);
  },

  async getReturnProtocol(userId: string): Promise<ReturnProtocol | null> {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.getReturnProtocol(userId);
    }

    const fatigue=await fetchFatigue(userId);
    return returnTraining(fatigue.last_session_at);
  },

  async reportInjury(userId: string, area: InjuryArea): Promise<MovementRestriction> {
    if (!isSupabaseConfigured() || !userId || userId === 'guest') {
      await delay(MOCK_DELAY);
      return mockFatigueRepository.reportInjury(userId, area);
    }

    return setMovementLimit(userId,area,true);
  },
};

export async function setMovementLimit(userId:string,area:InjuryArea,enabled:boolean):Promise<MovementRestriction>{
  const {data,error}=await getSupabaseBrowserClient().rpc('set_movement_limit',{area_key:area,enabled});
  if(error)throw new Error(error.message);
  await syncSupabasePlayerCompatibilityState(userId);
  return data as MovementRestriction;
}
