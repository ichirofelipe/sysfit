export function boxer(move='Guard'){
  const p=Array.from({length:33},()=>({x:.5,y:.22,visibility:.98,presence:.98}));
  const w=Array.from({length:33},()=>({x:0,y:0,z:0}));
  for(const side of [0,1]){
    const x=side===0 ? .64 : .36;
    const punch=move===(side===0?'Left':'Right') || move==='Mixed';
    p[11+side].x=x;p[11+side].y=.34;
    p[23+side].x=x;p[23+side].y=.69;
    p[15+side].x=x;p[15+side].y=.29;
    w[13+side]=punch?{x:0,y:0,z:-.28}:{x:0,y:.26,z:0};
    w[15+side]=punch?{x:0,y:0,z:-.56}:{x:0,y:.05,z:-.18};
  }
  if(move==='Duck')p.forEach(v=>v.y+=.145);
  return {p,w};
}
