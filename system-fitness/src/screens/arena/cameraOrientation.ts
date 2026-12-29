import {Capacitor,registerPlugin} from '@capacitor/core';
import type {Move} from '../../lib/trials';

const orientation=registerPlugin<{setWide:(options:{wide:boolean})=>Promise<void>}>('CameraOrientation');
// Session-only preferences, independent for standing and floor movements.
const sideViews=new Set<string>();
export function selectSide(move:string,side:boolean){
  if(side)sideViews.add(move);
  else sideViews.delete(move);
}
export function isSide(move:string){return sideViews.has(move);}

export async function prepareOrientation(move:Move|'climbers'|undefined,signal:AbortSignal){
  if(!move || move==='squat' || (move!=='climbers' && !isSide(move)) || signal.aborted)return;
  try{
    if(Capacitor.getPlatform()==='android'){
      signal.addEventListener('abort',()=>{void orientation.setWide({wide:false}).catch(()=>{});},{once:true});
      await orientation.setWide({wide:true});
    }else{
      const screenOrientation=screen.orientation as ScreenOrientation & {lock?:(value:string)=>Promise<void>};
      if(!screenOrientation?.lock)return;
      await screenOrientation.lock('landscape');
      if(signal.aborted){screenOrientation.unlock();return;}
      signal.addEventListener('abort',()=>screenOrientation.unlock(),{once:true});
    }
    if(!signal.aborted && innerHeight>innerWidth){
      await new Promise<void>(resolve=>{
        const done=()=>{
          clearTimeout(timer);
          window.removeEventListener('resize',done);
          signal.removeEventListener('abort',done);
          resolve();
        };
        const timer=setTimeout(done,700);
        signal.addEventListener('abort',done,{once:true});
        window.addEventListener('resize',done,{once:true});
      });
    }
  }catch{ /* On unsupported browsers the user can rotate the device manually. */ }
}
