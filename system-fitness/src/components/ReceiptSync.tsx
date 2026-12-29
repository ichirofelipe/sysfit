import { useEffect, useState } from 'react';
import { syncSupabasePlayerCompatibilityState } from '../services/supabasePlayerState';
import styles from '../screens/arena/Arena.module.css';

/** A confirmed result can outlive a failed profile refresh. Never submit it twice. */
export function ReceiptSync({userId}:{userId:string}) {
  const [status,setStatus]=useState<'loading'|'failed'|'done'>('loading');
  useEffect(()=>{
    if(status==='done')return;
    if(status==='failed'){
      const reconnect=()=>setStatus('loading');
      window.addEventListener('online',reconnect);
      return ()=>window.removeEventListener('online',reconnect);
    }
    let live=true;
    void syncSupabasePlayerCompatibilityState(userId).then(
      ()=>{if(live)setStatus('done');},
      ()=>{if(live)setStatus('failed');},
    );
    return ()=>{live=false;};
  },[status,userId]);

  if(status==='done')return null;
  if(status==='loading')return <p role="status">Result saved. Refreshing profile…</p>;
  return <div className={styles.card}>
    <p role="status">Result saved. Your profile may still show older stats.</p>
    <button className={styles.secondary} onClick={()=>setStatus('loading')}>Refresh profile</button>
  </div>;
}
