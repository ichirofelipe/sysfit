import { exams,crest } from './hunterArt';

type Trophy={id:string;title:string;hint:string;image:string;color:string};
const ice='#57e3ff',gold='#ffd477',violet='#c6a1ff',mint='#54f4bf';
function prize(id:string,title:string,hint:string,icon:number,color=ice):Trophy {
  return {id,title,hint,color,image:'/arena/icon-'+icon+'.webp'};
}
export const trophies:Trophy[]=[
  ...Object.keys(exams).map((rank,i)=>({
    id:'rank-'+rank,title:['Awakened','Vanguard of C','Relentless','Unshaken','Elite','Ascended','Paragon','Monarch'][i],
    hint:'Pass the Rank '+rank+' exam',image:rank==='Monarch'?'/arena/icon-11.webp':crest(rank),
    color:[mint,ice,violet,gold,'#ff977e','#ff83c5',violet,gold][i],
  })),
  prize('warden','Ironbreaker','Contribute to an Iron Warden victory',6,gold),
  prize('sovereign','Nightfall','Contribute to a Night Sovereign victory',7,violet),
  prize('rival','Duelist','Win a ranked duel',8),
  ...[9,12,18].map((n,i)=>prize('endless-'+n,['Survivor','Undying','Limitless'][i],'Clear '+n+' Survival stages in one run',2+i,[ice,mint,violet][i])),
  prize('sprint','First Light','Clear three dailies during days 1–7 of a month',0,mint),
  ...[4,8,12].map((n,i)=>prize('season-'+n,['Pathfinder','Vanguard','Ascendant'][i],'Score '+n+' Season Pass points in one month',9+i,[ice,violet,gold][i])),
  ...[1,2,3].map((n,i)=>prize('podium-'+n,['Champion','Silver Star','Bronze Star'][i],'Finish #'+n+' in your Season Pass division',11,[gold,'#dceaff','#ffab71'][i])),
  ...['strength','endurance','speed','survival','overall'].map((event,i)=>({
    id:'champ-'+event,title:['Strength Champion','Endurance Champion','Speed Champion','Survival Champion','Grand Champion'][i],
    hint:'Finish first in '+event+' in your Championship division at the monthly reset',
    image:'/arena/champ-'+event+'.svg',color:['#ff8872',mint,ice,violet,gold][i],
  })),
  prize('prestige','Eternal','Score 12+ points in three seasons',15,gold),
];
export function pinned(pins:string[]=[]){
  return pins.flatMap(id=>trophies.filter(t=>t.id===id)).slice(0,3);
}
