import type { Rank } from '../domain/types';
import { getNextManualExamTarget } from './formulas';

export const MOVES = {
  squat: { name:'Squats', unit:'reps', cue:'Stand tall, bend both knees, then stand fully upright.' },
  push: { name:'Push-ups', unit:'reps', cue:'Keep your body straight. Bend your elbows, then extend both arms.' },
  plank: { name:'Forearm plank', unit:'sec', cue:'Hold a straight shoulder-to-ankle line on your forearms.' },
};
export type Move = keyof typeof MOVES;
export type Mode = 'rank' | 'daily' | 'weekly' | 'survival' | 'raid';
export const TRIAL_COINS = {daily:25, weekly:150, survival:50, raid:40};
const promotionGold:Record<string,number>={D:250,C:350,B:500,A:650,S:800,SS:1000,SSS:1200,Monarch:1500};
export function trialReward(trial: Trial) {
  const gold=trial.mode==='rank'?promotionGold[trial.target]:TRIAL_COINS[trial.mode];
  const tokens=trial.mode==='rank'?5:trial.mode==='weekly'?3:1;
  return `+${gold} Gold · ${tokens} ${tokens===1?'Token':'Tokens'}`+(trial.mode==='raid'?' · 2 Iron fragments':'');
}
export interface Trial {
  mode: Mode;
  target: string;
  movements: Move[];
  goals: number[];
}
export type PresenceCue='up'|'down'|'level';
export const cueText={up:'Raise your hand above your shoulder',down:'Lower your hand to your side',level:'Hold your hand at shoulder height'};
export function matchesCue(cue:PresenceCue,height:number) {
  return Math.abs(height)<=250 && (cue==='up'?height>=35:cue==='down'?height<=-35:Math.abs(height)<=22);
}
export interface Run extends Trial {
  theme?:number|null;
  boss_phase?:number|null;
  overtime?:boolean;
  cues?: PresenceCue[];
  id: string;
  results: number[];
  period: string;
  passed: boolean | null;
  interrupted?: boolean;
  finished_at: string | null;
}
const targets: Partial<Record<Rank, number[]>> = {
  D:[6,3,10], C:[10,6,20], SS:[30,25,60], SSS:[35,30,75],
};
// Shared reset calendar. The database chooses the same card before issuing camera cues.
const dailyCards:Pick<Trial,'movements'|'goals'>[]=[
  {movements:["squat","push"],goals:[6,3]},
  {movements:["plank","squat"],goals:[12,6]},
  {movements:["push","plank"],goals:[4,10]},
  {movements:["squat","plank"],goals:[8,12]},
  {movements:["plank","push"],goals:[15,3]},
  {movements:["push","squat"],goals:[4,5]},
  {movements:["squat","push","plank"],goals:[4,2,8]},
  {movements:["plank","squat","push"],goals:[10,5,2]},
  {movements:["push","plank","squat"],goals:[3,8,4]},
];
export const themes=[
  {name:'Iron ascent',icon:4,movements:["squat","push","plank"],goals:[16,6,20]},
  {name:'Storm front',icon:1,movements:["push","plank","squat"],goals:[10,20,10]},
  {name:'Still water',icon:8,movements:["plank","squat","push"],goals:[35,10,6]},
] satisfies (Pick<Trial,'movements'|'goals'> & {name:string;icon:number})[];
export function weekIndex(day:string){
  return Math.floor((Date.parse(day)-Date.parse('2020-01-06'))/604800000);
}
export function weeklyTheme(day:string){return themes[weekIndex(day)%themes.length];}
export function dailyIndex(day:string){
  // Shuffle each nine-day deck identically for all players, including duel rivals.
  const dayNo=Date.parse(day)/86400000;
  let seed=Math.floor(dayNo/9)+100000;
  const deck=dailyCards.map((_,i)=>i);
  const previousLast=((seed-1)*48271%2147483647)%9;
  for(let i=8;i>0;i--){
    seed=seed*48271%2147483647;
    const j=seed%(i+1);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  if(deck[0]===previousLast)[deck[0],deck[1]]=[deck[1],deck[0]];
  return deck[dayNo%9];
}

const circuits:Partial<Record<Rank,Pick<Trial,'movements'|'goals'>>>={
  B:{movements:["squat","push","plank","squat","push","plank"],goals:[7,5,15,8,5,15]},
  A:{movements:["plank","squat","push","plank"],goals:[20,20,15,20]},
  S:{movements:["push","plank","squat","push"],goals:[10,50,25,10]},
};
export const rankRules:Record<string,{daily:number;weekly:number;brief:string}>={
  D:{daily:0,weekly:0,brief:'Complete your first three movement checks.'},
  C:{daily:1,weekly:0,brief:'Open with push-ups and hold steady before the squat finish.'},
  B:{daily:2,weekly:0,brief:'Two circuits. The second adds a squat to the opening set.'},
  A:{daily:3,weekly:0,brief:'Bookend the strength stages with two uninterrupted holds.'},
  S:{daily:4,weekly:1,brief:'Open with ten push-ups. Return for ten after the hold and squats.'},
  SS:{daily:0,weekly:2,brief:'Clear the squat opener, then a full minute of control before the strength stages.'},
  SSS:{daily:0,weekly:3,brief:'Two opening checks lead into three mastery targets.'},
  Monarch:{daily:0,weekly:3,brief:'Bank nine Survival stages. Repeat the Awakening circuit, then clear all three mastery targets.'},
};

export const bossPhases=['Breach the armor','Break the guard','Strike the core'];
export function raidPhase(damage:number){return Math.min(2,Math.floor(damage/2));}
export function survivalPattern(day:string){
  const patterns=[
    {name:'Mirror',order:[0,1,2,5,4,3,6,7,8],detail:'Round two reverses the opening order.'},
    {name:'Carousel',order:[0,1,2,4,5,3,8,6,7],detail:'A different movement opens each round.'},
    {name:'Reversal',order:[0,1,2,3,4,5,8,7,6],detail:'The final round opens with the hold and ends with squats.'},
  ];
  return patterns[dailyIndex(day)%3];
}
export function extraRound(round:number):Trial {
  // Rounds are open-ended. Cap each target well inside the four-minute stage window.
  const n=round-3;
  return {mode:'survival',target:'Survival',movements:['squat','push','plank'],
    goals:[Math.min(35,12+n*2),Math.min(30,6+n),Math.min(75,25+n*5)]};
}
export function getTrial(rank: Rank, mode: Mode, today: string, damage=0): Trial | null {
  const movements: Move[] = ['squat','push','plank'];
  if(mode==='daily')return {mode,target:'Daily',...dailyCards[dailyIndex(today)]};
  if(mode==='weekly'){
    const theme=weeklyTheme(today);
    return {mode,target:'Weekly',movements:theme.movements,goals:theme.goals};
  }
  if(mode==='survival'){
    const {order}=survivalPattern(today);
    const goals=[4,2,8,8,4,15,12,6,25];
    return {mode,target:'Survival',movements:order.map(i=>movements[i%3]),goals:order.map(i=>goals[i])};
  }
  if(mode==='raid')return raidBoss(today,damage).trial;
  // Monarch qualification is checked on the server before creating a scored run.
  if(mode==='rank' && rank==='SSS')return {mode,target:'Monarch',movements:[...movements,...movements],goals:[6,3,10,35,30,75]};
  const target = getNextManualExamTarget(rank);
  if(!target)return null;
  const circuit=circuits[target as Rank];
  if(circuit)return {mode,target,...circuit};
  const goals=targets[target as Rank]!;
  const rotation=target==='C'?1:target==='SS'?2:0;
  const order=[rotation,(rotation+1)%3,(rotation+2)%3];
  const opening:Move[]=target==='SS'?['squat']:target==='SSS'?['push','plank']:[];
  const openGoals=target==='SS'?[6]:target==='SSS'?[3,10]:[];
  return {mode,target,movements:[...opening,...order.map(i=>movements[i])],goals:[...openGoals,...order.map(i=>goals[i])]};
}

export function raidBoss(today:string,damage=0):{trophy:'warden'|'sovereign';name:string;art:string;trial:Trial;ability:string;detail:string} {
  const iron=weekIndex(today)%2===0;
  const moves:Move[]=iron?['push','squat','plank']:['plank','squat','push'];
  const phase=raidPhase(damage);
  const rotate=<T,>(list:T[])=>[...list.slice(phase),...list.slice(0,phase)];
  const goals=iron?[5,10,15]:[20,8,5];
  goals[phase]+=phase*(moves[phase]==='plank'?5:1);
  const sequence=rotate(moves), targets=rotate(goals);
  if(phase>0){
    const attack=iron?'squat':'plank';
    const idx=sequence.indexOf(attack);
    const [amount]=targets.splice(idx,1);
    const small=Math.floor(amount/3);
    const finish=phase===1?small:amount-small;
    sequence.splice(idx,1);
    sequence.unshift(attack);sequence.push(attack);
    targets.unshift(amount-finish);targets.push(finish);
  }
  return {trophy:iron?'warden':'sovereign',ability:iron?'Iron counter':'Nightfall',
    detail:phase===0?'Breach the armor to trigger a split attack.':
      (iron?'Squats':'Plank holds')+' open and close this phase. The longer set comes '+(phase===1?'first.':'last.'),
    name:iron?'Iron Warden':'Night Sovereign',art:iron?'/arena/iron-warden.webp':'/arena/night-sovereign.webp',
    trial:{mode:'raid',target:'Raid',movements:sequence,goals:targets}};
}

export function practiceTrial(move:string|null):Trial {
  const key=move==='push'||move==='plank'?move:'squat';
  return {mode:'daily',target:'Practice',movements:[key],goals:[{squat:6,push:3,plank:10}[key]]};

}
export const titleOf = (t:Trial) => t.target==='Practice'?MOVES[t.movements[0]].name+' practice':t.mode==='survival'?'Survival':t.mode==='raid'?'Boss raid':t.mode === 'rank' ? 'Rank '+t.target+' exam' : t.target+' challenge';

export type Frame = [number,number,number,number,number];
type Point = { x:number; y:number; visibility?:number };
function angle(a:Point,b:Point,c:Point) {
  const diff = Math.abs(Math.atan2(a.y-b.y,a.x-b.x)-Math.atan2(c.y-b.y,c.x-b.x));
  return Math.round(Math.min(diff,2*Math.PI-diff)*180/Math.PI);
}
// Only the position check needs wrist height. No video or landmarks leave the device.
export function wristHeight(body:Point[]) {
  const sides=[0,1].map(offset=>[11,15,23].map(i=>body[i+offset]));
  const confidence=(points:Point[])=>Math.min(...points.map(p=>p?.visibility??0));
  const side=sides.sort((a,b)=>confidence(b)-confidence(a))[0];
  const [shoulder,wrist,hip]=side;
  if (confidence(side)<.55 || hip.y-shoulder.y<.08) return;
  return Math.round(100*(shoulder.y-wrist.y)/(hip.y-shoulder.y));
}

export const onePersonCue='Keep only one person in view';
type Reading={frame:Frame;side:number;cue?:undefined}|{frame:null;cue:string;side?:undefined};
// Prefer a complete side over a high-confidence but cropped one. Keep the
// previous side through small confidence fluctuations, never mix joints.
export function readPose(poses:Point[][],width:number,height:number,ms:number,previous?:number,squat=false,stable?:Point):Reading {
  if(poses.length>1)return {frame:null,cue:onePersonCue};
  if(!poses.length || poses[0].length<29 || !(width>0 && height>0) || !Number.isFinite(width+height+ms))
    return {frame:null,cue:'Step into view, side-on'};
  const joints=squat?[11,23,25,27]:[11,23,25,27,13,15];
  const sides=[0,1].map(offset=>{
    const points=joints.map(i=>poses[0][i+offset]);
    const confidence=Math.min(...points.map(p=>Number.isFinite(p?.visibility)?p.visibility!:0));
    return {offset,points,confidence:confidence+(previous===offset ? .08 : 0)};
  }).sort((a,b)=>b.confidence-a.confidence);
  let cue='';
  for(const {points,offset} of sides){
    const weak=points.findIndex(p=>!p || !Number.isFinite(p.visibility) || ((p.visibility??0)<.55 && p!==stable));
    if(weak>=0){cue||='Keep your '+['shoulder','hip','knee','ankle','elbow','wrist'][weak]+' visible';continue;}
    if(points.some(p=>!(p.x>.01 && p.x<.99))){cue||='Move toward the center of the frame';continue;}
    if(points.some(p=>!(p.y>.01 && p.y<.99))){cue||='Step back to fit your full body';continue;}
    const [s,h,k,a,e,w]=points.map(p=>({x:p.x*width,y:p.y*height}));
    const length=(u:Point,v:Point)=>Math.hypot(u.x-v.x,u.y-v.y);
    if(length(s,h)<Math.min(width,height)*.11){cue||='Move closer to the camera';continue;}
    if([...(squat?[]:[length(e,w),length(s,e)]),length(h,k),length(k,a)].some(n=>n<5)){
      cue||='Turn side-on so the camera can see your joints';continue;
    }
    const tilt=Math.round(Math.atan2(Math.abs(s.y-h.y),Math.abs(s.x-h.x))*180/Math.PI);
    return {frame:[ms,angle(h,k,a),squat?0:angle(s,e,w),angle(s,h,k),tilt],side:offset};
  }
  return {frame:null,cue};
}

export function framingCue(poses:Point[][],width:number,height:number) {
  return readPose(poses,width,height,0).cue??'';
}

export function sample(poses:Point[][],width:number,height:number,ms:number) {
  return readPose(poses,width,height,ms).frame;
}

export function counter(move: Move, feedback?: (cue:string, current:number)=>void) {
  let score=0, up:number|undefined, down:number|undefined, held:number|undefined;
  let last=-Infinity;
  return ([ms,knee,elbow,hip,tilt]:Frame) => {
    // Private practice can resume after losing sight of the player. Only
    // completed reps survive a gap. A partial rep or hold cannot span it.
    if(ms-last>900 || ms<=last)up=down=held=undefined;
    last=ms;
    const flat=tilt<=30 && hip>=150 && knee>=150;
    if (move==='plank') {
      if (flat && elbow>=60 && elbow<=120) {
        held ??= ms;
        score=Math.max(score,Math.floor((ms-held)/1000));
        feedback?.('Holding steady', Math.floor((ms-held)/1000));
      } else {
        held=undefined;
        feedback?.(flat?'Hold reset · check forearm position':'Hold reset · check body alignment',0);
      }
      return score;
    }
    const extended=move==='squat' ? tilt>=60 && knee>=155 && hip>=150 : flat && elbow>=150;
    const bent=move==='squat' ? tilt>=35 && knee<=110 && hip<=130 : flat && elbow<=105;
    const tooFast=extended && down!==undefined && up!==undefined && (ms-down<200 || ms-up<800);
    if (extended) {
      if (down!==undefined && up!==undefined && ms-down>=200 && ms-up>=800) {
        score++; up=ms; down=undefined;
      }
      up ??= ms;
    } else if (bent && up!==undefined && ms-up>=250) down ??= ms;
    else if (move==='push' ? !flat : tilt<35) up=down=undefined;
    const cue = tooFast?'Waiting for a controlled return · hold the finish':
      move==='squat' && tilt<35?'Torso out of range · return to the start':
      move==='squat' && down===undefined && knee<=110 && hip>130?'Hip bend not detected':
      move==='push' && !flat ? 'Check shoulder-to-ankle alignment'
      : up===undefined ? (move==='push'?'Start with arms extended':'Start standing tall')
      : down!==undefined ? (move==='push'?'Return to extended arms':'Return to standing')
      : move==='push' && elbow<150 ? (bent?'Pause at the bottom':'Bend both elbows · depth not reached')
      : move==='push' ? 'Lower under control' : 'Bend both knees';
    feedback?.(cue,score);
    return score;
  };
}

export function calibrationCue(move:Move,frame:Frame|null){
  if(!frame)return 'Show one full body in the camera.';
  const [,knee,elbow,hip,tilt]=frame;
  if(move==='squat')return tilt>=60 && knee>=155 && hip>=150?'':'Stand tall with your knees and hips extended.';
  if(tilt>30)return 'Keep the phone level. Raise it slightly if it points up.';
  if(hip<150)return 'Line up your shoulders, hips and ankles.';
  if(knee<150)return move==='push'?'Straighten your legs. If already straight, offset the phone slightly.':'Show your legs straight, knees and ankles in view.';
  if(move==='push')return elbow>=150?'':'Start at the top with your arms extended.';
  return elbow>=60 && elbow<=120?'':'Show your forearms and bent elbows to the camera.';
}
