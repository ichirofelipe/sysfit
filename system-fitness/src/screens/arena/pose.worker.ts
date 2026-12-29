import {cameraDetector} from '../../lib/cameraDetector';
import {cameraOptions,presenceThreshold} from '../../lib/posePipeline';

let model:Awaited<ReturnType<typeof cameraDetector>>;
let push=false;
type Job={files:{wasmLoaderPath:string;wasmBinaryPath:string};push:boolean;full:boolean;practice:boolean;gpu:boolean;follow:boolean} | {bitmap:ImageBitmap;ms:number;push:boolean};
self.onmessage=async({data}:MessageEvent<Job>)=>{
  try{
    if('files' in data){
      const options=cameraOptions(data.push,data.full);
      if(data.gpu){
        // Give the delegate its own worker context, never the preview.
        const canvas=new OffscreenCanvas(1,1);
        if(!canvas.getContext('webgl2'))throw Error('Worker WebGL2 unavailable');
        Object.assign(options,{canvas});
        Object.assign(options.baseOptions,{delegate:'GPU'});
      }
      push=data.push;
      model=await cameraDetector(data.files,options,data.follow,data.practice);
      self.postMessage({ready:true});
    }else{
      if(push!==data.push){
        await model.setOptions({minPosePresenceConfidence:presenceThreshold(data.push)});
        push=data.push;
      }
      const result=model.detectForVideo(data.bitmap,data.ms);
      try{
        self.postMessage({landmarks:result.landmarks,worldLandmarks:result.worldLandmarks});
      }finally{result.close();}
    }
  }catch{self.postMessage({failed:true});}
  finally{if('bitmap' in data)data.bitmap.close();}
};
