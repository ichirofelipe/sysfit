import type {Pixel} from './frontPush';

// A stationary joint may briefly drop below the normal visibility threshold.
// Return at most one *current* point for a second look. Never copy a position,
// fill a missing observation, or let a weak reading refresh its own reference.
const joints=[13,14,15,16,25,26,27,28,29,30,31,32];
export function jointContinuity(){
  const clear=new Map<number,{ms:number;x:number;y:number}>();
  let last=-Infinity,w=0,h=0;
  return (poses:Pixel[][],width:number,height:number,ms:number):Pixel|undefined=>{
    if(poses.length!==1 || !Number.isFinite(ms) || !(width>0 && height>0)){
      clear.clear();
      return;
    }
    if(ms<=last || ms-last>200 || w!==width || h!==height)clear.clear();
    last=ms;w=width;h=height;
    const body=poses[0];
    const inside=(p:Pixel)=>p && p.x>.01 && p.x<.99 && p.y>.01 && p.y<.99;
    if(![0,1].some(i=>[body[11+i],body[23+i]].every(p=>inside(p) && (p.visibility??0)>=.55))){
      clear.clear();
      return;
    }
    let candidate:Pixel|undefined;
    let matches=0;
    for(const i of joints){
      const point=body[i],ref=clear.get(i);
      if(!inside(point)){clear.delete(i);continue;}
      const {x,y,visibility=0,presence=0}=point;
      if(visibility>=.6){
        clear.set(i,{ms,x,y});
      }else if(ref && ms-ref.ms<=200 && visibility>=.35 && presence>=.95 &&
        Math.hypot((x-ref.x)*w,(y-ref.y)*h)<=.035*Math.min(w,h)){
        if(visibility<.55){candidate=point;matches++;}
      }else clear.delete(i);
    }
    return matches===1?candidate:undefined;
  };
}
