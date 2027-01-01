import { hunterRanks } from './hunterArt';

export const gates = [
  ['Abandoned Ruins','Stone Guardian','#5ff4f8'],
  ['Crimson Caverns','Bloodfang','#ff8165'],
  ['Frozen Sanctuary','Frost Revenant','#a3dcff'],
  ['Forgotten Cathedral','Fallen Knight','#ffb274'],
  ['Abyssal Fortress','Abyss Commander','#cf96ff'],
  ['Celestial Citadel','Fallen Seraph','#ffda75'],
  ['Void Dominion','World Devourer','#b3fb75'],
  ['Eternal Abyss','Primordial Sovereign','#ff576c'],
  ['Throne of Eternity','The First King','#dcadff'],
].map(([zone,boss,color],i)=>({zone,boss,color,rank:hunterRanks[i],art:'/gates/'+i+'.webp'}));

const names=[
  ['Shard Crab','Moss Lancer'],['Dusk Bat','Red Ravager'],['Ice Scorpion','Glacier Yeti'],
  ['Gargoyle','Hollow Guard'],['Rift Watcher','Abyss Reaver'],['Halo Owl','Sun Sentinel'],
  ['Void Mantis','Thorn Knight'],['Ash Cobra','Hellblade'],['Royal Jackal','Crown Lich'],
];
export function enemies(tier:number){
  const gate=gates[tier];
  return [
    {name:names[tier][0],art:'/gates/scout-'+tier+'.webp',role:'Scout'},
    {name:names[tier][1],art:'/gates/guard-'+tier+'.webp',role:'Elite'},
    {name:gate.boss,art:gate.art,role:'Boss'},
  ];
}
export type GearStats={attack:number;hp:number;agility:number;speed:number;guard:number};
const relicSlots={Weapon:'attack',Armor:'hp',Head:'agility',Back:'speed',Aura:'guard'} as const;
export const statLabels={attack:'Attack',hp:'HP',agility:'Agility',speed:'Speed',guard:'Guard'};

export function perk(piece:import('../services/forge').Piece){
  if(piece.slot==='Companion')return powers[piece.item];
  // Older public card snapshots only include the art index.
  const {art}=piece;
  const n=piece.bonus??(art<16||art>35?0:art<32?Math.floor((art-16)/4)+1:art-31);
  const stat=relicSlots[piece.slot];
  return n?'+'+n+(stat==='guard'?'% ':' ')+statLabels[stat]:powers[piece.item];
}

export function gearStats(worn:import('../services/forge').Item[]):GearStats {
  const stats={attack:0,hp:0,agility:0,speed:0,guard:0};
  for(const item of worn){
    if(item.slot!=='Companion' && item.worn && item.bonus)stats[relicSlots[item.slot]]=item.bonus;
  }
  return stats;
}

// These weapons add damage on dungeon hits only. PvP uses the relic stats above.
export const gateWeaponDamage:Partial<Record<string,number>>={arc:3,blade:6};

export const powers:Record<string,string>={
  arc:`+5% workout XP · Arc Slash (+${gateWeaponDamage.arc} attack in Dungeon Gates)`,
  veil:'+5% training Gold',
  solar:'+10% companion progress',
  helm:'+5% workout XP',
  plate:'+10% training Gold',
  blade:`+10% workout XP · Great Cleave (+${gateWeaponDamage.blade} attack in Dungeon Gates)`,
  aura:'Warden aura · Visual effect',
  ember:'Fang · Extra strike damage',
  frost:'Frostbite · Block and slow the marker for two turns',
  storm:'Dive · Guaranteed critical hit',
  abyss:'Venom · Poison for three turns',
  shadow:'Shadowfire · Hit boss and shade together',
  phoenix:'Rekindle · Heal and revive once per fight',
  leviathan:'Tidal shield · Block the entire hit',
  eternal:'Time shift · Slow the marker for extra turns',
  sentinel:'Bulwark · Reduce damage across the next enemy combo',
};
export function fullSet(kit:string[]){
  return ['helm','plate','blade'].every(id=>kit.includes(id));
}
type Path=[number,number][];
function interpolate(t:number,path:Path){
  for(let i=1;i<path.length;i++){
    const [x,y]=path[i];
    if(t<=x){
      const [start,from]=path[i-1];
      return from+(t-start)*(y-from)/(x-start);
    }
  }
  return path[path.length-1][1];
}
export function meterPosition(ms:number,span:number,path?:Path){
  const t=100-Math.abs(100-(Math.max(0,ms)*100/span)%200);
  return path?interpolate(t,path):t;
}
export type Defense={impact:number;radius:number;perfect:number;hit:number;extent?:number;reverse?:boolean;path?:Path;index:number;count:number};
export const blockLabels={
  perfect:'Perfect parry',good:'Blocked',miss:'Missed',early:'Too early',dodge:'Dodged',shield:'Shielded',
};

// The old path points end at 52. Scale the entire approach to meet
// the left edge of the server's Agility-adjusted dodge zone.
export function defensePosition(ms:number,d:Omit<Defense,'index'|'count'>,intent:string){
  const lead=d.impact-d.radius;
  const extent=d.extent??16;
  if(ms>=lead)return Math.min(100,68+extent*(ms-d.impact)/d.radius);
  const t=Math.max(0,(ms-650)/(lead-650));
  if(d.path)return interpolate(100*t,d.path)*(68-extent)/52;
  if(intent==='Feint')return t<.36?100*t:t<.65?36-(t-.36)*40:24.4+(t-.65)*27.6/.35;
  return 52*(intent==='Crush'?t*t:t*(.35+.65*t));
}
export type Fight={
  skills?:GearStats;
  tier:number;turn:number;nonce:string;status:'active'|'won'|'lost';rewarded:boolean;
  hp:number;maxHp:number;boss:number;maxBoss:number;hit:number;intent:string;
  gear?:GearStats;kit:string[];buddy:string|null;power:number;petCd:number;attackLimit:number;
  warden:boolean;target:number;span:number;counter:boolean;poison:number;revive:boolean;
  boost?:string;resistance?:number;guard?:number;
  attack:number;goldZone:number;outerZone:number;agility:number;enemyAgility:number;
  wave?:number;higher?:boolean;speed?:number;enemySpeed?:number;fast?:boolean;path?:Path;
  hunterHits:number;enemyHits:number;swing:number;lastTaken?:number;
  defense?:Defense;parries?:number;dodges?:number;empowered?:boolean;timedOut?:boolean;block?:keyof typeof blockLabels;effects?:string;attackType?:string;
  shade?:number;chill?:number;damage?:number;taken?:number;grade?:number;events?:string;loot?:number;
};
export type GateData={
  skills?:GearStats;
  rank:typeof hunterRanks[number];keys:number;trained:boolean;records:Record<number,number>;soloRecords:Record<number,number>;
  boost?:string;remaining?:number;provisional?:boolean;
  gear?:GearStats;speed:number;agility:number;scouting:[hp:number,speed:number,enemyHits:number,agility:number,hunterHits:number][]|null;
  elapsed:number;expired:boolean;fight:Fight|null;
};
