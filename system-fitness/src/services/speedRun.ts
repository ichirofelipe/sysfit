import {distanceTracker} from '../lib/distanceTest';

// Only these three integers leave the device. Neither the route nor absolute
// timestamps are needed by the scoring RPC.
export type SpeedSample=[elapsedMs:number,centimetres:number,accuracyDm:number];
type Options={
  signal:AbortSignal;
  begin:()=>Promise<void>;
  checkpoint:(samples:SpeedSample[])=>Promise<void>;
  progress:(elapsed:number,metres:number)=>void;
  tone:(hz:number)=>void;
};

export function trackSpeedRun({signal,begin,checkpoint,progress,tone}:Options) {
  return new Promise<SpeedSample[]>((resolve,reject)=>{
    const gps=navigator.geolocation;
    if(!gps || signal.aborted || document.hidden){
      reject(Error('Open SYSFIT on a device with precise location to start.'));return;
    }
    const read=distanceTracker();
    const samples:SpeedSample[]=[];
    const opened=performance.now();
    let watch:number|undefined,lock:WakeLockSentinel|undefined;
    let phase:'finding'|'starting'|'armed'|'running'|'closed'='finding';
    let origin=0,armedAt=0;
    let sent=false,verified=false,finished=false;

    function close(){
      phase='closed';
      if(watch!=null)gps.clearWatch(watch);
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange',hide);
      signal.removeEventListener('abort',stop);
      void lock?.release().catch(()=>{});
    }
    function fail(error:unknown){
      if(phase==='closed')return;
      close();reject(error);
    }
    function stop(){fail(Error('Run stopped. No score submitted.'));}
    function hide(){if(document.hidden)fail(Error('Run interrupted. Keep SYSFIT visible. No score submitted.'));}
    function update(){
      if(phase==='closed')return;
      const now=performance.now();
      if(phase!=='running'){
        if(now-opened>45000 || (phase==='armed' && now-armedAt>5000))
          fail(Error('Could not get a clear GPS signal. Try again in an open area.'));
        return;
      }
      const elapsed=now-origin;
      const [last,cm]=samples[samples.length-1];
      if(elapsed-last>6000){fail(Error('GPS signal lost. No score submitted.'));return;}
      progress(Math.min(60,Math.floor(elapsed/1000)),Math.round(cm/100));
      if(elapsed>=30000 && !sent){
        if(last<27000 || elapsed>36000){fail(Error('Missed the live GPS check. Try again.'));return;}
        sent=true;
        void checkpoint(samples.filter(([ms])=>ms<=30000)).then(()=>{verified=true;},fail);
      }
      if(elapsed<60000)return;
      if(!finished){finished=true;tone(520);}
      // Give the next fix a moment to arrive so a sample spanning the finish
      // can be clipped to exactly one minute. Never include extra run time.
      if(last<60000 && elapsed<62000)return;
      if(last<57000 || !verified){fail(Error('Missing GPS or connection at the finish. No score submitted.'));return;}
      close();resolve(samples);
    }
    function position(pos:GeolocationPosition){
      if(phase==='closed' || phase==='starting')return;
      const {latitude:lat,longitude:lon,accuracy}=pos.coords;
      const time=pos.timestamp;
      if(![lat,lon,accuracy,time].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lon)>180 ||
        accuracy<=0 || accuracy>10 || Date.now()-time>2000 || time>Date.now()+1000)return;
      if(phase==='finding'){
        phase='starting';
        void begin().then(()=>{
          if(phase!=='closed'){phase='armed';armedAt=performance.now();}
        },fail);
        return;
      }
      const now=performance.now();
      const previous=samples.at(-1);
      const elapsed=previous?Math.round(now-origin):0;
      if(previous && Math.min(elapsed,60000)-previous[0]<250)return;
      if(previous && elapsed-previous[0]>6000){fail(Error('GPS signal lost. No score submitted.'));return;}
      const fix=read({lat,lon,accuracy,time},Date.now());
      if(fix.state==='waiting')return;
      if(fix.state!=='ok'){fail(Error('Unreliable GPS movement. No score submitted.'));return;}
      if(!previous){
        origin=now;phase='running';tone(900);
      }
      let cm=Math.round(fix.meters*100);
      if(previous && elapsed>60000){
        cm=Math.round(previous[1]+(cm-previous[1])*(60000-previous[0])/(elapsed-previous[0]));
      }
      samples.push([Math.min(elapsed,60000),cm,Math.ceil(accuracy*10)]);
      update();
    }
    const clock=window.setInterval(update,200);
    document.addEventListener('visibilitychange',hide);
    signal.addEventListener('abort',stop);
    if(navigator.wakeLock)void navigator.wakeLock.request('screen').then(handle=>{
      if(phase==='closed')void handle.release().catch(()=>{});
      else lock=handle;
    }).catch(()=>{});
    try{
      const id=gps.watchPosition(position,err=>fail(Error(err.code===1?
        'Allow precise location or choose the squat test.':'GPS unavailable. Try again outdoors.')),
      {enableHighAccuracy:true,maximumAge:0,timeout:30000});
      watch=id;
      if(signal.aborted || isClosed())gps.clearWatch(id);
    }catch{fail(Error('GPS unavailable on this device.'));}
    function isClosed(){return phase==='closed';}
  });
}
