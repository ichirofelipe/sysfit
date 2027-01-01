import type { RewardAmounts } from '../../components/HunterTokens';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { trophies } from '../../lib/trophies';
import { useAuthStore } from '../../stores/useAuthStore';

export type Step=RewardAmounts & {id:string;count:number;goal:number;claimed:boolean};
export type Path={
  season:string;points:number;tasks:Step[];collection:string[];
  balance?:RewardAmounts;received?:RewardAmounts & {count:number};
};
export type Achievement=Step & {
  group:'Journey'|'Arena'|'Trophies';title:string;hint:string;image:string;to:string;
};

export async function requestPath(owner:string,claimKey:string|null=null):Promise<Path>{
  if(useAuthStore.getState().currentUser?.id!==owner)throw new Error('Account changed');
  const {data,error}=await getSupabaseBrowserClient().rpc('hunter_path',{claim_key:claimKey});
  if(error || !Array.isArray(data?.tasks) || useAuthStore.getState().currentUser?.id!==owner){
    throw new Error('Progress unavailable');
  }
  return data;
}

const chapters:Record<string,[Achievement['group'],string,string,string,number]>={
  awaken:['Journey','Awakening','Complete your hunter setup','/profile',0],
  first:['Journey','First steps','Finish one full workout','/missions',1],
  promote:['Journey','Recognition','Pass your first rank exam','/arena?mode=rank',2],
  team:['Journey','Recruitment','Join a clan','/social/clans',4],
  trials:['Arena','Challenger','Clear daily trials on three days','/arena?mode=daily',5],
  duel:['Arena','Rivalry','Score a point in a finished duel','/arena?mode=duel',6],
  ascend:['Journey','Ascension','Pass a Rank C or higher exam','/arena?mode=rank',7],
  weekly:['Arena','Weekly challenger','Clear a weekly trial','/arena?mode=weekly',1],
  clears:['Arena','Ten clears','Clear 10 Arena trials or exams','/arena',8],
  streak:['Arena','7-day streak','Stay active seven days in a row with Arena clears','/arena?mode=daily',3],
};
function trophyLink(id:string){
  if(id.startsWith('rank-'))return '/arena?mode=rank';
  if(id.startsWith('champ-'))return '/arena?mode=championship';
  if(id.startsWith('endless-'))return '/arena?mode=survival';
  if(id==='warden'||id==='sovereign')return '/arena?mode=raid';
  if(id==='rival')return '/arena?mode=duel';
  if(id==='sprint')return '/arena?mode=daily';
  return '/arena?mode=season';
}

export const ready=(step:Step)=>!step.claimed && step.count>=step.goal;
export function achievements(path:Path){
  const rows:Achievement[]=[];
  for(const step of path.tasks){
    const chapter=chapters[step.id];
    if(!chapter || (step.id==='first' && !legacyTrainingEnabled && !step.claimed && !ready(step)))continue;
    const [group,title,hint,to,icon]=chapter;
    rows.push({...step,group,title,hint,to,image:'/arena/icon-'+icon+'.webp'});
  }
  for(const trophy of trophies){
    const step=path.tasks.find(t=>t.id==='trophy-'+trophy.id);
    if(step)rows.push({...step,group:'Trophies',title:trophy.title,hint:trophy.hint,image:trophy.image,to:trophyLink(trophy.id)});
  }
  const order=(row:Achievement)=>ready(row)?0:row.claimed?2:1;
  return rows.sort((a,b)=>order(a)-order(b) || (order(a)===1?b.count/b.goal-a.count/a.goal:0));
}
