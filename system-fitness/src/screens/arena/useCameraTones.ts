import {useCallback,useEffect,useRef} from 'react';

// Open playback from the existing start gesture. Device audio settings
// govern audibility. Camera setup and scoring never wait for playback.
export function useCameraTones(){
  const audio=useRef<AudioContext|null>(null);
  function enableAudio(){
    try{
      if(typeof AudioContext==='undefined')return;
      if(!audio.current || audio.current.state==='closed')audio.current=new AudioContext();
      if(audio.current.state!=='running')void audio.current.resume().catch(()=>{});
    }catch{ /* Playback is unavailable on this device. */ }
  }
  const tone=useCallback((hz:number)=>{
    const ctx=audio.current;
    if(!ctx || ctx.state!=='running')return;
    try{
      const oscillator=ctx.createOscillator();
      const gain=ctx.createGain();
      oscillator.frequency.value=hz;
      gain.gain.setValueAtTime(.08,ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.16);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime+.17);
    }catch{ /* Camera scoring stays independent of audio output. */ }
  },[]);
  useEffect(()=>()=>{
    const ctx=audio.current;
    audio.current=null;
    if(ctx && ctx.state!=='closed')void ctx.close().catch(()=>{});
  },[]);
  return {enableAudio,tone};
}
