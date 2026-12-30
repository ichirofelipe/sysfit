export type Fix={lat:number;lon:number;accuracy:number;time:number};
export const runTests=[
  {label:'3 min',seconds:180},{label:'6 min',seconds:360},{label:'12 min',seconds:720},
  {label:'1 km',meters:1000},{label:'3 km',meters:3000},{label:'5 km',meters:5000},
  {label:'30 min walk',seconds:1800},
  {label:'60 sec',seconds:60},
] as const;
export function distance(a:Fix,b:Fix){
  const rad=Math.PI/180;
  const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(h,1)));
}
// Anchor to the last accepted point until displacement exceeds the local
// noise floor. Never bridge a tracking loss or count a rejected jump.
export function distanceTracker(){
  let anchor:Fix|undefined,last:Fix|undefined,meters=0;
  return (p:Fix,now:number)=>{
    const invalid=![p.lat,p.lon,p.time,p.accuracy].every(Number.isFinite)||Math.abs(p.lat)>90||
      Math.abs(p.lon)>180||p.time>now+1000||now-p.time>5000||p.accuracy<=0||p.accuracy>20;
    if(invalid || (last && p.time<=last.time))return {meters,state:'waiting'} as const;
    if(last && p.time-last.time>12000)return {meters,state:'lost'} as const;
    if(!anchor)anchor=p;
    const d=distance(anchor,p);
    if(d>Math.max(3,(anchor.accuracy+p.accuracy)*.4)){
      if(d>10*(p.time-anchor.time)/1000+Math.max(anchor.accuracy,p.accuracy))
        return {meters,state:'jump'} as const;
      meters+=d;
      anchor=p;
    }
    last=p;
    return {meters,state:'ok'} as const;
  };
}
export function formatTime(seconds:number){
  const n=Math.floor(seconds);
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
}
