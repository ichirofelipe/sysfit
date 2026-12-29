import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { services } from '../../services';
import type { SystemNotification } from '../../domain/types';

export function useInbox(){
  const userId=useAuthStore(state=>state.currentUser?.id ?? 'guest');
  const [items,setItems]=useState<SystemNotification[]>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [version,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    services.systemOverlay.getNotifications(userId).then(rows=>{
      if(active){setItems(rows);setError('');}
    },()=>{if(active)setError('Could not load notifications.');});
    return ()=>{active=false;};
  },[userId,version]);

  async function update(action:'read'|'dismiss'|'clear',id?:string){
    if(busy)return;
    setBusy(true);setError('');
    try {
      if(action==='clear'){
        await services.systemOverlay.clearNotifications(userId);
        setItems([]);
      }else if(id && action==='read'){
        await services.systemOverlay.markNotificationRead(userId,id);
        setItems(list=>list?.map(item=>item.id===id?{...item,read:true}:item));
      }else if(id){
        await services.systemOverlay.dismissNotification(userId,id);
        setItems(list=>list?.filter(item=>item.id!==id));
      }
    }catch{setError('Could not update notifications. Try again.');}
    finally{setBusy(false);}
  }
  return {items,busy,error,update,reload:()=>retry(n=>n+1)};
}
