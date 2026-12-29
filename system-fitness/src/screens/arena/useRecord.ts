import { useMissionDay } from '../../services/useMissionDay';
import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { loadRecord } from '../../services/arena';

export function useRecord() {
  const today=useMissionDay();
  const id=useAuthStore(state=>state.currentUser?.id);
  const [loaded,setLoaded]=useState<{id:string;today:string;data:Awaited<ReturnType<typeof loadRecord>>}>();
  const record=loaded && loaded.id===id && loaded.today===today?loaded.data:undefined;
  const [error,setError]=useState('');
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if (!id) return;
    let live=true;
    void loadRecord(id).then(data=>{if(live){setLoaded({id,today,data});setError('');}},
      e=>{if(live)setError(e.message);});
    return ()=>{live=false;};
  },[id,version,today]);
  return {record,today,error,reload:()=>setVersion(n=>n+1)};
}
