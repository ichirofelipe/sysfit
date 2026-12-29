import type {PoseLandmarkerResult} from '@mediapipe/tasks-vision';

type Reading=Pick<PoseLandmarkerResult,'landmarks'|'worldLandmarks'> & {gpu:boolean};
type Detect=(video:HTMLVideoElement,ms:number,pushStage?:boolean)=>Promise<Reading|undefined>;
type Reply=Reading & {ready?:boolean;failed?:boolean};

// One transferable frame in flight. Never build a backlog on a slower phone.
// WebViews without worker support use the same model on the main thread.
export async function poseWorker(signal:AbortSignal,loader:string,binary:string,push:boolean,full:boolean,practice:boolean,gpu=false,follow=false):Promise<Detect|undefined>{
  if(typeof Worker==='undefined' || typeof OffscreenCanvas==='undefined' || typeof createImageBitmap==='undefined')return;
  let worker:Worker;
  try{worker=new Worker(new URL('./pose.worker.ts',import.meta.url));}catch{return;}
  let pending:((value:Reply|undefined)=>void)|undefined;
  function close(){
    worker.terminate();
    signal.removeEventListener('abort',close);
    pending?.(undefined);
  }
  signal.addEventListener('abort',close,{once:true});
  worker.onmessage=({data}:MessageEvent<Reply>)=>pending?.(data.failed?undefined:data);
  worker.onerror=e=>{e.preventDefault();close();};
  worker.onmessageerror=close;
  function send(job:object,transfer:Transferable[],timeout:number){
    return new Promise<Reply|undefined>(resolve=>{
      const timer=setTimeout(close,timeout);
      pending=value=>{clearTimeout(timer);pending=undefined;resolve(value);};
      try{worker.postMessage(job,transfer);}
      catch{pending(undefined);}
    });
  }
  const files={wasmLoaderPath:new URL(loader,location.href).href,wasmBinaryPath:new URL(binary,location.href).href};
  const init=await send({files,push,full,practice,gpu,follow},[],8000);
  if(!init?.ready){
    close();
    // A failed GPU graph can leave a broken context. Start CPU inference
    // in a clean worker before falling back to the main thread.
    if(gpu && !signal.aborted)return poseWorker(signal,loader,binary,push,full,practice,false,follow);
    return;
  }
  return async(video:HTMLVideoElement,ms:number,pushStage=push):Promise<Reading|undefined>=>{
    let bitmap:ImageBitmap|undefined;
    try{
      bitmap=await createImageBitmap(video);
      if(signal.aborted)return;
      const reply=await send({bitmap,ms,push:pushStage},[bitmap],2000);
      if(reply)return {...reply,gpu};
    }catch{ /* Fall back if the WebView cannot transfer a camera image. */ }
    finally{bitmap?.close();}
    close();
  };
}
