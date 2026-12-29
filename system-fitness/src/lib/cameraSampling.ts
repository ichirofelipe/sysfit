// The full model can update the preview more frequently than the official
// scorer accepts samples. Only forward real observations, in capture order.
export const fastIntervalMs=32;
export function cameraEvidence(){
  let accepted=-Infinity,reported=-Infinity;
  return (ms:number,valid:boolean)=>{
    if(ms-accepted<80 || (!valid && ms-reported<80))return false;
    if(valid)accepted=ms;
    reported=ms;
    return true;
  };
}

export type CameraRate={
  preview?:number; detector:number; tracked:number; samples:number; background:boolean;
  device?:'GPU'|'CPU'; latencyMs?:number;
};

// Elapsed seconds, not the frame rate requested from the device. Preview
// uses browser presentation counters and is omitted when unsupported.
export function cameraMeter(){
  let started=-1,first:number|undefined,total=0,usable=0,samples=0;
  return (now:number,presented:number|undefined,valid:boolean,sent:boolean,background:boolean):CameraRate|undefined=>{
    if(started<0){started=now;first=presented;return;}
    total++;
    if(valid)usable++;
    if(valid && sent)samples++;
    const seconds=(now-started)/1000;
    if(seconds<2)return;
    const result={
      preview:presented!=null && first!=null && presented>first ? Math.round((presented-first)/seconds) : undefined,
      detector:Math.round(total/seconds),tracked:Math.round(100*usable/total),
      samples:Math.round(samples/seconds*10)/10,background,
    };
    started=now;first=presented;total=usable=samples=0;
    return result;
  };
}
