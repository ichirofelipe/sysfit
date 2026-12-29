import {afterEach,expect,it,vi} from 'vitest';
import {capture} from '../screens/arena/camera';
import {pose} from './labPoses';
import {poseStart} from '../lib/poseStart';
import {edgeCue,poseReader} from '../lib/posePipeline';
import {cameraDetector} from '../lib/cameraDetector';
import {cameraOptions} from '../lib/posePipeline';
import {poseWorker} from '../screens/arena/poseWorker';

const create=vi.hoisted(()=>vi.fn());
vi.mock('@mediapipe/tasks-vision',()=>({PoseLandmarker:{createFromOptions:create}}));
afterEach(()=>{
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  create.mockReset();
});

function setup(){
  const track={stop:vi.fn(),addEventListener:vi.fn()};
  const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};
  const getUserMedia=vi.fn().mockResolvedValue(stream);
  vi.stubGlobal('navigator',{mediaDevices:{getUserMedia}});
  const video=document.createElement('video');
  Object.defineProperties(video,{readyState:{value:4},videoWidth:{value:640},videoHeight:{value:480}});
  vi.spyOn(video,'play').mockResolvedValue();
  const controller=new AbortController();
  const close=vi.fn();
  const result={landmarks:[pose('jacks')],close:vi.fn()};
  const model={detectForVideo:vi.fn(()=>result),close};
  create.mockResolvedValue(model);
  return {controller,track,video,model,result,getUserMedia};
}

it('falls back to a fresh CPU worker when the GPU delegate is unavailable',async()=>{
  const requests:boolean[]=[],terminated=vi.fn();
  class WorkerStub{
    terminate=terminated;
    onmessage?:(event:unknown)=>void;
    postMessage(job:{files?:object;gpu:boolean}){
      if(job.files)requests.push(job.gpu);
      const data=job.files?job.gpu?{failed:true}:{ready:true}:{landmarks:[],worldLandmarks:[]};
      queueMicrotask(()=>this.onmessage?.({data}));
    }
  }
  vi.stubGlobal('Worker',WorkerStub);
  vi.stubGlobal('OffscreenCanvas',class {});
  vi.stubGlobal('createImageBitmap',async()=>({close:vi.fn()}));
  const controller=new AbortController();
  const detect=await poseWorker(controller.signal,'loader','binary',false,false,true,true);
  expect(requests).toEqual([true,false]);
  expect(await detect!(document.createElement('video'),500)).toMatchObject({gpu:false,landmarks:[]});
  controller.abort();
  expect(terminated).toHaveBeenCalledTimes(2);
});

it.each(['mixed','championship','assessment','push','lab','boxing'])('prefers GPU for %s and preserves model selection',async mode=>{
  const {controller,video}=setup();
  const calls:{gpu?:boolean;push:boolean;full?:boolean;follow?:boolean}[]=[];
  class WorkerStub{
    terminate=vi.fn();
    onmessage?:(event:unknown)=>void;
    postMessage(job:{files?:object;push:boolean}){
      calls.push(job);
      const data=job.files?{ready:true}:{landmarks:[],worldLandmarks:[]};
      queueMicrotask(()=>this.onmessage?.({data}));
    }
  }
  vi.stubGlobal('Worker',WorkerStub);
  vi.stubGlobal('OffscreenCanvas',class {});
  vi.stubGlobal('createImageBitmap',async()=>({close:vi.fn()}));
  let step:()=>void,push=mode==='push'||mode==='championship';
  const now=vi.spyOn(performance,'now').mockReturnValue(4000);
  vi.stubGlobal('requestAnimationFrame',(cb:()=>void)=>{step=cb;return 1;});
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const rate=vi.fn(),fail=vi.fn(),receive=vi.fn();
  const full=push||mode==='mixed';
  const inspect=mode==='lab'||mode==='boxing'?()=>true:undefined;
  await capture(video,controller.signal,receive,fail,null,inspect,full?()=>push:undefined,undefined,
    {fast:['assessment','push','boxing'].includes(mode),onRate:rate,boxing:mode==='boxing'});
  await new Promise(resolve=>setTimeout(resolve,0));
  expect(calls[0]).toMatchObject({gpu:true,push,full,follow:mode==='push'});
  expect(calls[1].push).toBe(push);
  if(mode==='mixed')push=true;
  now.mockReturnValue(6100);video.currentTime=2.1;
  step!();
  await new Promise(resolve=>setTimeout(resolve,0));
  expect(calls[2].push).toBe(push);
  expect(rate).toHaveBeenCalledWith(expect.objectContaining({device:'GPU',background:true}));
  expect(fail).not.toHaveBeenCalled();
  controller.abort();
});

it('follows a single body but checks the whole scene on every scored push-up frame',async()=>{
  const {video,model,result}=setup();
  const tracked={landmarks:[pose('climbers')],close:vi.fn()};
  const tracker={detectForVideo:vi.fn(()=>tracked),close:vi.fn()};
  create.mockResolvedValueOnce(model).mockResolvedValueOnce(tracker);
  const reader=await cameraDetector({wasmBinaryPath:'a',wasmLoaderPath:'b'},cameraOptions(true,true),true);
  expect(create.mock.calls.map(args=>args[1].numPoses)).toEqual([2,1]);
  expect(reader.detectForVideo(video,0)).toBe(tracked);
  expect(result.close).toHaveBeenCalledOnce();
  result.landmarks.push(pose('climbers'));
  expect(reader.detectForVideo(video,120)).toBe(result);
  expect(model.detectForVideo).toHaveBeenCalledTimes(2);
  expect(tracker.detectForVideo).toHaveBeenCalledOnce();
  reader.close();
  expect(tracker.close).toHaveBeenCalledOnce();
  expect(model.close).toHaveBeenCalledOnce();
});

it('keeps checking a crowded practice scene until it clears and closes the original detector on fallback',async()=>{
  const {video,model,result}=setup();
  const tracker={detectForVideo:vi.fn(()=>result),close:vi.fn()};
  create.mockResolvedValueOnce(model).mockResolvedValueOnce(tracker);
  const files={wasmBinaryPath:'a',wasmLoaderPath:'b'};
  const reader=await cameraDetector(files,cameraOptions(true,true),true,true);
  reader.detectForVideo(video,0);
  reader.detectForVideo(video,125);
  expect(model.detectForVideo).toHaveBeenCalledOnce();
  result.landmarks.push(pose('climbers'));
  reader.detectForVideo(video,420);
  reader.detectForVideo(video,545);
  expect(model.detectForVideo).toHaveBeenCalledTimes(3);
  expect(tracker.detectForVideo).toHaveBeenCalledTimes(2);
  reader.close();
  create.mockResolvedValueOnce(model).mockRejectedValueOnce(Error('Unavailable'));
  const fallback=await cameraDetector(files,cameraOptions(true,true),true);
  expect(fallback.detectForVideo(video,750)).toBe(result);
  fallback.close();
  expect(model.close).toHaveBeenCalledTimes(2);
});

it('requests a portrait feed and the widest zoom, tolerating unsupported WebView controls',async()=>{
  const {controller,track,video,getUserMedia}=setup();
  vi.stubGlobal('innerHeight',780);
  vi.stubGlobal('innerWidth',360);
  vi.stubGlobal('requestAnimationFrame',()=>20);
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const applyConstraints=vi.fn().mockRejectedValue(new Error('Unsupported zoom'));
  Object.assign(track,{getCapabilities:()=>({zoom:{min:.6,max:3}}),applyConstraints});
  await capture(video,controller.signal,vi.fn(),vi.fn(),null,undefined,()=>true);
  expect(getUserMedia).toHaveBeenCalledWith({audio:false,video:expect.objectContaining({
    facingMode:'user',width:{ideal:480},height:{ideal:640},resizeMode:{ideal:'none'},
  })});
  expect(applyConstraints).toHaveBeenCalledWith({advanced:[{zoom:.6}]});
  expect(video.play).toHaveBeenCalledOnce();
  controller.abort();
});

it('explains cropped joints and never replaces the two-person warning',()=>{
  const p=pose('jacks');
  p[15].x=1.02;
  expect(edgeCue(p,true,false)).toMatch(/Arms cut off/);
  expect(poseReader(true)([p,p],undefined,480,640,100).cue).toMatch(/one person/);
  p[15].x=.4;p[15].y=1.1;
  expect(edgeCue(p,true,false)).toMatch(/Tilt down/);
  p[15].y=-.1;
  expect(edgeCue(p,true,false)).toMatch(/Tilt up/);
  p[27].y=1.05;
  expect(edgeCue(p,false,true)).toMatch(/ankles/);
});

it('closes the final frame before releasing the camera and detector on a target stop',async()=>{
  const {controller,track,video,model,result,getUserMedia}=setup();
  const worldLandmarks=[result.landmarks[0].map(point=>({...point,z:-.2}))];
  Object.assign(result,{worldLandmarks});
  vi.spyOn(performance,'now').mockReturnValue(5000);
  const cancel=vi.fn();
  vi.stubGlobal('requestAnimationFrame',()=>20);
  vi.stubGlobal('cancelAnimationFrame',cancel);
  const inspect=vi.fn(()=>{queueMicrotask(()=>controller.abort());return true;});
  const ranked=vi.fn();
  await capture(video,controller.signal,ranked,vi.fn(),null,inspect);
  expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({audio:false}));
  expect(inspect).toHaveBeenCalledWith(result.landmarks,640,480,5000,worldLandmarks);
  expect(ranked).not.toHaveBeenCalled();
  expect(result.close.mock.invocationCallOrder[0]).toBeLessThan(model.close.mock.invocationCallOrder[0]);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(model.close).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalledWith(20);
  expect(video.srcObject).toBeNull();
});

it('uses the setup decision for the guide and releases the result before a synchronous stop',async()=>{
  const {controller,video,track,result,model}=setup();
  const ctx={clearRect:vi.fn(),fillRect:vi.fn(),stroke:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),strokeStyle:''};
  const overlay=document.createElement('canvas');
  Object.defineProperty(overlay,'getContext',{value:()=>ctx});
  const now=vi.spyOn(performance,'now').mockReturnValue(5000);
  let next:()=>void;
  const raf=vi.fn((cb:()=>void)=>{next=cb;return 21;});
  vi.stubGlobal('requestAnimationFrame',raf);
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const align=poseStart('push');
  const fail=vi.fn();
  const p=pose('climbers');
  for(const side of [0,1])p[13+side]={x:436/640,y:344/480,visibility:1};
  result.landmarks=[p];
  await capture(video,controller.signal,(frame,_,cue,ms)=>{
    const status=align(frame,cue,ms);
    if(status.ready)controller.abort();
    return status.tracking;
  },fail,overlay);
  expect(ctx.strokeStyle).toBe('#ffba66');
  for(let i=1;i<=31;i++){
    now.mockReturnValue(5000+i*125);
    video.currentTime=i*.125;
    for(const side of [0,1]){
      p[13+side].x=380/640;
      p[15+side].visibility=i%5===0 ? .51 : .85;
    }
    next!();
    expect(ctx.strokeStyle).toBe('#41fbd8');
  }
  expect(fail).not.toHaveBeenCalled();
  expect(result.close).toHaveBeenCalledTimes(32);
  expect(result.close.mock.invocationCallOrder.at(-1)).toBeLessThan(model.close.mock.invocationCallOrder[0]);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(raf).toHaveBeenCalledTimes(31);
});

it('does not replay a frozen video frame and fails instead of waiting forever',async()=>{
  const {controller,video,model}=setup();
  const now=vi.spyOn(performance,'now').mockReturnValue(5000);
  let next:()=>void;
  vi.stubGlobal('requestAnimationFrame',(cb:()=>void)=>{next=cb;return 21;});
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const fail=vi.fn(()=>controller.abort());
  await capture(video,controller.signal,vi.fn(),fail);
  now.mockReturnValue(5300);next!();
  now.mockReturnValue(10100);next!();
  expect(model.detectForVideo).toHaveBeenCalledOnce();
  expect(fail).toHaveBeenCalledOnce();
  expect(video.srcObject).toBeNull();
});

it('releases a late permission grant after leaving the page without loading a model',async()=>{
  const {controller,video,track}=setup();
  const pending=capture(video,controller.signal,vi.fn(),vi.fn(),null,()=>true);
  controller.abort();
  await pending;
  expect(track.stop).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it('uses Full for a push-up session and never selects a person out of a crowd',async()=>{
  const {controller,video,result}=setup();
  result.landmarks.push(pose('jacks'));
  vi.spyOn(performance,'now').mockReturnValue(6000);
  vi.stubGlobal('requestAnimationFrame',()=>22);
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const receive=vi.fn();
  await capture(video,controller.signal,receive,vi.fn(),null,undefined,()=>true);
  expect(create.mock.calls[0][1]).toMatchObject({numPoses:2,minPosePresenceConfidence:.95,baseOptions:{modelAssetPath:'/pose_landmarker_full.task'}});
  expect(receive).toHaveBeenCalledWith(null,undefined,'Keep only one person in view',6000);
  controller.abort();
});

it('changes pose confidence only for the push-up stage, without running inference during a change',async()=>{
  const {controller,video,model}=setup();
  const now=vi.spyOn(performance,'now').mockReturnValue(5000);
  let next:()=>void,push=false;
  vi.stubGlobal('requestAnimationFrame',(cb:()=>void)=>{next=cb;return 21;});
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const setOptions=vi.fn().mockResolvedValue(undefined);
  Object.assign(model,{setOptions});
  await capture(video,controller.signal,vi.fn(),vi.fn(),null,undefined,()=>push);
  expect(create.mock.calls[0][1].minPosePresenceConfidence).toBe(.5);
  push=true;
  now.mockReturnValue(5100);video.currentTime=.1;
  next!();await Promise.resolve();
  expect(model.detectForVideo).toHaveBeenCalledOnce();
  expect(setOptions).toHaveBeenCalledWith({minPosePresenceConfidence:.95});
  next!();
  expect(model.detectForVideo).toHaveBeenCalledTimes(2);
  push=false;
  next!();await Promise.resolve();
  expect(setOptions).toHaveBeenLastCalledWith({minPosePresenceConfidence:.5});
  controller.abort();
});
