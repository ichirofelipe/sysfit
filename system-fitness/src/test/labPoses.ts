import type {Experiment,Landmark} from '../lib/movementLab';

// Synthetic pixel coordinates for a 640 × 480 stream. All counters receive actual landmarks.
export function pose(key:Experiment,phase='start'):Landmark[]{
  const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
  const set=(index:number,x:number,y:number)=>{p[index]={x:x/640,y:y/480,visibility:1};};
  const front=key==='jacks' || key==='knees';
  const plank=key==='climbers'||phase==='plank';
  const air=phase==='flight'?24:0;
  set(0,front?320:350,108-air);
  for(let i=0;i<2;i++){
    const sign=i===0?-1:1;
    const shift=front?sign*18:0;
    set(11+i,320+(front?sign*32:0),150-air);
    set(15+i,320+sign*42,248);
    set(23+i,320+shift,250-air);
    set(25+i,320+shift,325-air);
    set(27+i,320+shift,400-air);
    set(29+i,310+shift,405-air);
    set(31+i,342+shift,411-air);
    if(plank){
      set(11+i,380,288);set(15+i,380,400);set(23+i,280,325);
      set(25+i,205,355);set(27+i,130,385);
    }
    if(phase==='open'||phase==='arms')set(15+i,320+sign*65,72);
    if(phase==='open'||phase==='legs')set(27+i,320+sign*82,400);
    if(phase==='crouch'||phase==='seated'||phase==='back'||phase==='forward'){
      set(11+i,252,218);set(23+i,252,318);set(25+i,320,318);
      if(i===1 && phase==='back'){set(25+i,252,365);set(27+i,190,400);}
      if(i===1 && phase==='forward'){set(25+i,335,318);set(27+i,440,400);}
    }
    if(phase==='raised'||(i===0 && phase==='single'))set(29+i,310,385);
    if(phase===(i===0?'left':'right')){
      if(plank){set(25+i,322,375);set(27+i,240,390);}
      else{set(25+i,320+sign*78,247);set(27+i,320+sign*78,330);}
    }
  }
  return p;
}
