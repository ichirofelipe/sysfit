import { useEffect, useState } from 'react';
import { getLocalMissionDayKey } from './sessionPersistence';

// Refresh on the UTC+8 boundary and when a sleeping device wakes back up.
export function useMissionDay(){
  const [today,setToday]=useState(()=>getLocalMissionDayKey());
  useEffect(()=>{
    const refresh=()=>setToday(getLocalMissionDayKey());
    const next=Date.parse(today+'T00:00:00+08:00')+86400000;
    const timeout=setTimeout(refresh,Math.max(0,next-Date.now())+30);
    window.addEventListener('pageshow',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      clearTimeout(timeout);
      window.removeEventListener('pageshow',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[today]);
  return today;
}
