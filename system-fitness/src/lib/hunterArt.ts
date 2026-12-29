import type { Rank } from '../domain/types';

export const hunterRanks: Rank[] = ['E','D','C','B','A','S','SS','SSS','Monarch'];
export const portraitSets = {
  'portrait-jade': { name:'Jade Serpent', color:'#53edb3', price:450 },
  'portrait-ronin': { name:'Moonlit Ronin', color:'#ff94bf', price:600 },
  'portrait-neon': { name:'Neon Rush', color:'#ffa352', price:750 },
  'portrait-lion': { name:'Lionheart', color:'#ffca63', price:650 },
  'portrait-tide': { name:'Ocean Phantom', color:'#55ffeb', price:550 },
  'portrait-shade': { name:'Nightshade', color:'#ff6278', price:750 },
} as const;
export type PortraitSet = keyof typeof portraitSets;
export const sets = Object.keys(portraitSets) as PortraitSet[];
export const variants = ['male','female'] as const;
export type Variant = typeof variants[number];
export const originals = {male:'Male hunter',female:'Female hunter',silver:'Silver hunter',ember:'Ember hunter'};
type Original = keyof typeof originals;
export type HunterArt = Original | `rank-${Rank}-${Variant}` | `${PortraitSet}-${Variant}`;
export type ArtChoice = HunterArt | `auto-${Variant}`;
export type IconChoice = ArtChoice | 'badge';
export const portraits = {male:'/hunter.webp',female:'/hunter-female.webp',silver:'/arena/silver.webp',ember:'/arena/ember.webp'} as Record<HunterArt,string>;
export const hunterNames = {...originals} as Record<HunterArt,string>;
export const iconPath = (art:HunterArt)=>'/hunters/icons/'+art+'.webp';
export const rankArt = (rank:Rank,variant:Variant):HunterArt=>`rank-${rank}-${variant}`;
export const setArt = (id:PortraitSet,variant:Variant):HunterArt=>`${id}-${variant}`;
export const isSet = (id:string):id is PortraitSet=>Object.hasOwn(portraitSets,id);
export const isAuto = (choice?:IconChoice)=>!choice || choice.startsWith('auto-');
export function variantFor(choice?:IconChoice,sex?:string):Variant {
  if (!choice || choice==='badge') return sex==='female'?'female':'male';
  return choice==='female'||choice==='ember'||choice.endsWith('-female')?'female':'male';
}
export function resolveArt(choice:ArtChoice|undefined,rank:Rank,sex?:string):HunterArt {
  if(choice && Object.hasOwn(portraits,choice) && (!choice.startsWith('rank-') ||
      hunterRanks.indexOf(choice.split('-')[1] as Rank)<=hunterRanks.indexOf(rank))) return choice as HunterArt;
  return rankArt(hunterRanks.includes(rank)?rank:'E',variantFor(choice,sex));
}
for (const variant of variants) {
  for(const rank of hunterRanks){
    const key=rankArt(rank,variant);
    portraits[key]='/hunters/'+key+'.webp';
    hunterNames[key]='Rank '+rank+' · '+variant+' hunter';
  }
  for(const id of sets){
    const key=setArt(id,variant);
    portraits[key]='/hunters/'+key+'.webp';
    hunterNames[key]=portraitSets[id].name+' · '+variant;
  }
}
export const exams:Record<string,string>={D:'Awakening',C:'Foundation',B:'Physical endurance',A:'Strength and control',S:'Elite conditioning',SS:'Advanced multi-stage trials',SSS:'Exceptional mastery',Monarch:'Monarch qualification'};
export function gate(target:string){
  if(target==='Monarch')return '/arena/gate-SSS.webp';
  if(target==='Survival')return '/arena/gate-S.webp';
  if(target==='Raid')return '/arena/gate-A.webp';
  if(target==='Weekly')return '/arena-portal.webp';
  return '/arena/gate-'+(Object.hasOwn(exams,target)?target:'daily')+'.webp';
}
export const crest=(rank:string)=>'/arena/'+rank+'.webp';
