import {getSupabaseBrowserClient} from '../lib/supabase';

export const modes={
  clash:{name:'Hunter Clash',caption:'1v1 · Timed combat',art:'B'},
  fitness:{name:'Fitness Duel',caption:'1v1 · 60s camera test',art:'Daily'},
  royale:{name:'Battle Royale',caption:'8 hunters · Elimination',art:'S'},
} as const;
export type Game=keyof typeof modes;
export const rules={hunter:'Hunter stats',equal:'Equal stats',push:'Push-ups',squat:'Squats'};
export type Rule=keyof typeof rules;
export type Player={
  seat:number;name:string;ready:boolean;hp:number;max:number;counter:boolean;out:number|null;
  withdrawn:boolean;started:string|null;done:boolean;reps:number|null;
};
export type Room={
  gear?:import('../lib/dungeon').GearStats|null;
  id:string;code:string|null;mode:Game;rules:Rule;seats:number;me:number;players:Player[];
  status:'waiting'|'playing'|'finished'|'expired';balance:number;fee:number;credit:number;
  now:string;expires:string;starts:string;turn:number;stage:number;target:number;guard:number;
  rival:number|null;meter:{span:number;gold:number;blue:number}|null;attacked:boolean;defended:boolean;
  feedback:{dealt:number;taken:number;attack:number|null;defense:number|null}|null;
  champion:number|null;results:{stage:number;pair:number[];winner:number|null;forfeit:boolean;tieBreak:boolean}[];
};
export type Lobby=Room|{id?:undefined;balance:number;relics?:boolean};
export type Action='view'|'find'|'create'|'join'|'ready'|'leave'|'attack'|'defend'|'begin'|'submit'|'stop'|'checkpoint';
export async function multiplayer<T=Lobby>(owner:string,action:Action,params:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await getSupabaseBrowserClient().rpc('pvp_room',{payload:{...params,owner,action}});
  if(error?.code==='PGRST202')throw Error('Multiplayer needs the Phase 82 database update.');
  if(error||!data)throw Error(error?.message||'Could not reach the room. Try again.');
  return data as T;
}
