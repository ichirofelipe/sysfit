import {PoseLandmarker} from '@mediapipe/tasks-vision';
import {cameraOptions} from './posePipeline';

type Files={wasmLoaderPath:string;wasmBinaryPath:string};
type Source=Parameters<PoseLandmarker['detectForVideo']>[0];

// Multi-person mode searches for a second body even during a stable rep.
// From the floor it can replace the whole skeleton with a single bent arm.
// A dedicated tracker follows the original body. Keep a separate full-frame
// check for multiple people, with veto over every scored observation.
export async function cameraDetector(files:Files,options:ReturnType<typeof cameraOptions>,follow=false,practice=false){
  const scene=await PoseLandmarker.createFromOptions(files,options);
  let tracker:PoseLandmarker|undefined;
  if(follow){
    try{
      // Each GPU graph owns its context. Sharing the scene canvas can
      // corrupt the second pass during a push-up.
      const separate='canvas' in options?{canvas:new OffscreenCanvas(1,1)}:{};
      tracker=await PoseLandmarker.createFromOptions(files,{...options,...separate,numPoses:1});
    }
    catch{ /* Memory-limited devices retain the original scene detector. */ }
  }
  let lastScan=-Infinity;
  return {
    close(){tracker?.close();scene.close();},
    setOptions:(settings:{minPosePresenceConfidence:number})=>scene.setOptions(settings),
    detectForVideo(source:Source,ms:number){
      if(!tracker)return scene.detectForVideo(source,ms);
      // Unrated practice can spend more of the frame budget on tracking.
      // Always recheck a crowded frame before resuming.
      if(!practice || ms-lastScan>=400){
        const scan=scene.detectForVideo(source,ms);
        if(scan.landmarks.length>1){lastScan=-Infinity;return scan;}
        lastScan=ms;
        scan.close();
      }
      return tracker.detectForVideo(source,ms);
    },
  };
}
