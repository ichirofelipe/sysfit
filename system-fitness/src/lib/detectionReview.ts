export interface ObserverCheck {
  movement:string; unit:string; goal:number|null; difference:number; observed:number; detected:number;
  usableFrames:number; totalFrames:number; trackingGaps:number;
}

// A preset stops on the detector's count. Pooling those trials with unconstrained
// attempts would bias the result, especially for movements with early stops.
export function detectionReview(rows:ObserverCheck[]){
  const groups=new Map<string,ObserverCheck[]>();
  for(const row of rows){
    const key=row.movement+' · '+(row.goal===null?'Free':'Target '+row.goal);
    const group=groups.get(key)??[];
    group.push(row);
    groups.set(key,group);
  }
  return [...groups].map(([key,group])=>{
    const sum=(f:(r:ObserverCheck)=>number)=>group.reduce((n,r)=>n+f(r),0);
    return {
      key,n:group.length,unit:group[0].unit,goal:group[0].goal,
      bias:sum(r=>r.difference)/group.length,mae:sum(r=>Math.abs(r.difference))/group.length,
      over:sum(r=>Math.max(r.difference,0)),under:sum(r=>Math.max(-r.difference,0)),
      falseClears:group.filter(r=>r.goal!==null && r.detected>=r.goal && r.observed<r.goal).length,
      missedClears:group.filter(r=>r.goal!==null && r.detected<r.goal && r.observed>=r.goal).length,
      usable:Math.round(100*sum(r=>r.usableFrames)/Math.max(1,sum(r=>r.totalFrames))),
      gaps:sum(r=>r.trackingGaps),
    };
  });
}
