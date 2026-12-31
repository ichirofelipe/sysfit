import { useCallback, useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '../lib/supabase';
import { STARTER_RATING } from '../lib/starterStats';
import { useMissionDay } from './useMissionDay';
import { useAuthStore } from '../stores/useAuthStore';
import type { Move } from '../lib/trials';
import { syncSupabasePlayerCompatibilityState } from './supabasePlayerState';

export const checks: {move:Move; seconds:number; name:string; instruction:string}[] = [
  {move:'push',seconds:45,name:'Strength',instruction:'Push-ups · Begin with arms extended. Return to the top for each rep.'},
  // The previous five-check battery stored squat results in slot 2. New
  // individual Agility runs use ShadowBoxing and have no fixed duration.
  {move:'squat',seconds:24,name:'Agility',instruction:'Previous squat assessment'},
  {move:'plank',seconds:60,name:'Endurance',instruction:'Forearm plank · Longest continuous hold. Stay in frame if you rest.'},
  {move:'squat',seconds:45,name:'Speed',instruction:'Squat cadence · Complete controlled reps with a full return to standing.'},
  {move:'squat',seconds:60,name:'Stamina',instruction:'Sustained squats · Keep a steady pace. Rest in view when needed.'},
];
export const attributes=['strength','speed','stamina','agility','endurance'] as const;
export type Attribute=typeof attributes[number];
type Scores=Record<Attribute,number>;
export type MeasurementRecord={
  legacy?:boolean;
  finished:string;best:number;next:string;count:number;
  previousBest?:number|null;
  runBest?:number|null;
  squatBest?:number|null;
  recent:{at:string;raw:number;rating:number;cap?:number;rules?:number|null}[];
};
export type RecordsByAttribute=Partial<Record<Attribute,MeasurementRecord>>;
export const checkKeys:Attribute[]=['strength','agility','endurance','speed','stamina'];
export function freshness(record:MeasurementRecord|undefined,now:number){
  if(!record)return 'Unmeasured';
  const days=(now-Date.parse(record.finished))/86400000;
  return days>=60?'Expired':days>=30?'Outdated':'Current';
}
export function ratingChange(record:MeasurementRecord|undefined){
  const [latest,prior]=record?.recent??[];
  return latest && prior && latest.rules===prior.rules && latest.cap===prior.cap?latest.rating-prior.rating:null;
}
export const boons:Record<string,string>={
  'upper-body':'Iron Fist · +8% base attack',
  'lower-body':'Ground Breaker · +8% damage resistance',
  'full-body':'Battle Ready · +4% base attack and HP',
  'cardio-endurance':'Second Wind · +10% HP',
  'core-stability':'Unbreakable · 8% wider gold zone',
  'mobility-recovery':'Flow State · 8% wider outer zone',
};
export type Assessment={
  ratingCap?:number;
  baseStats?:Scores;
  speedSeconds?:number;
  speedTarget?:number;
  speedRun?:{seconds:60;meters:number;squatCap:number};
  agilityTarget?:number;
  agilityMode?:'reps'|'boxing';
  boxingMotion?:boolean;
  pushRecoveryMs?:number;
  records?:RecordsByAttribute;competitive?:boolean;
  history:{finished:string; scores:Scores & {discipline:number}; measured:Scores;results:number[]}[];
  gate:{target:string;qualified:boolean;requirements:Scores}|null;
  discipline:number; next:string|null; serverTime:string;
  stage:{index:number;ready:string;nonce:string|null;results:number[];expires:string;started:string|null;seed?:number}|null;
  reward:{run:string;kind:string;choice:'buff'|'gold'|null}|null;
  buff:{kind:string;remaining:number;expires:string}|null;
  mastery:Record<string,number>;
};
// An older deployment still checkpoints Speed at 15s. Private practice
// runs locally, so it can use the new window even before the upgrade.
export function assessmentCheck(index:number,data?:Assessment,practice=false){
  const check=checks[index];
  if(index!==3 || practice)return check;
  return {...check,seconds:data?.speedSeconds??30};
}
// An official zero replaces the starter rating. Never write these fallbacks
// into history, which represents only completed official tests.
export function effectiveRating(data:Assessment,key:Attribute) {
  return data.records?.[key]?.recent[0]?.rating ?? data.history[0]?.scores[key]
    ?? data.baseStats?.[key] ?? STARTER_RATING;
}

export function recommendation(data:Assessment) {
  const latest=data.history[0], gate=data.gate;
  if(!latest || !gate)return;
  const gap=(key:Attribute)=>gate.requirements[key]-effectiveRating(data,key);
  const key=attributes.reduce((a,b)=>gap(b)>gap(a)?b:a);
  if(gap(key)<=0)return;
  const kind={strength:'upper-body',speed:'lower-body',agility:'lower-body',stamina:'cardio-endurance',endurance:'core-stability'}[key];
  return {key,kind,gap:gap(key)};
}

export async function checkpoint(owner:string,nonce:string,frames:import('../lib/trials').Frame[]|import('../lib/shadowBoxing').BoxFrame[]|import('./speedRun').SpeedSample[]){
  const {data,error}=await getSupabaseBrowserClient().rpc('hunter_assessment',{payload:{owner,action:'checkpoint',nonce,frames}});
  if(error || !data?.ok)throw new Error(error?.message??'Failed live assessment check.');
}

export function useAssessment(){
  const day=useMissionDay();
  const owner=useAuthStore(s=>s.currentUser?.id);
  const [state,set]=useState<{owner:string;data:Assessment}>();
  const [error,fail]=useState('');
  const request=useCallback(async(action='view',params:Record<string,unknown>={})=>{
    if(!owner)throw new Error('Sign in to assess your hunter.');
    const {data,error}=await getSupabaseBrowserClient().rpc('hunter_assessment',{payload:{...params,owner,action}});
    if(error?.code==='PGRST202')throw new Error('Hunter Assessment needs the SYSFIT phase 69–71 database update.');
    if(error || !data?.history)throw new Error(error?.message || 'Assessment service unavailable.');
    if(useAuthStore.getState().currentUser?.id!==owner)throw new Error('Account changed.');
    // Older servers return points in the same raw field now used for reps.
    if(data.records?.agility && data.agilityMode!=='boxing')data.records.agility.legacy=true;
    set({owner,data});fail('');
    if(action==='claim'||(action==='submit' && !data.stage)){
      void syncSupabasePlayerCompatibilityState(owner).catch(()=>fail('Saved. Reopen your profile to refresh.'));
    }
    return data as Assessment;
  },[owner]);
  useEffect(()=>{
    let active=true;
    if(owner)void Promise.resolve().then(()=>active?request():undefined).catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[owner,request,day]);
  return {data:state?.owner===owner?state?.data:undefined,error,request};
}
