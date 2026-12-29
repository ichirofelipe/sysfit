import {useState} from 'react';
import {useAuthStore} from '../../stores/useAuthStore';
import {getSupabaseBrowserClient,localDemo} from '../../lib/supabase';
import {services} from '../../services';
import a from '../arena/Arena.module.css';

export function DeleteAccount(){
  const user=useAuthStore(s=>s.currentUser);
  const [phrase,setPhrase]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [open,setOpen]=useState(false);
  if(!user || localDemo)return null;
  async function remove(){
    if(!user || busy || phrase!=='DELETE')return;
    const owner=user.id;
    setBusy(true);setError('');
    const client=getSupabaseBrowserClient();
    async function step(confirmation:string){
      if(useAuthStore.getState().currentUser?.id!==owner)throw new Error('Account changed. Reopen settings.');
      const {data,error}=await client.rpc('remove_my_account',{confirmation,expected_owner:owner});
      if(error)throw new Error(error.message);
      return data;
    }
    try{
      const files=await step('preview');
      if(!Array.isArray(files)||files.some(f=>typeof f!=='string'||!f.startsWith(owner+'/')))throw new Error('Could not verify uploaded files.');
      if(files.length){
        const {error}=await client.storage.from('avatars').remove(files);
        if(error)throw new Error('Could not remove all avatars. Please retry.');
      }
      if(await step('DELETE')!==true)throw new Error('Could not confirm deletion. Check your account before retrying.');
      try{localStorage.removeItem('sysfit:workout:v1:'+owner);}catch{/* Device storage is unavailable. */}
      if(useAuthStore.getState().currentUser?.id===owner){
        try{await services.auth.logOut();}
        catch{setError('Account deleted. Log out to clear this device.');}
      }
    }catch(e){setError(e instanceof Error?e.message:'Could not confirm deletion. Check your connection.');}
    finally{setBusy(false);}
  }
  return <section className={a.card}>
    <button className={a.secondary} disabled={busy} aria-expanded={open} onClick={()=>{setOpen(!open);setPhrase('');setError('');}}>
      {open?'Cancel':'Delete my account'}
    </button>
    {open && <>
      <p>Permanently delete {user.email || user.name} from SYSFIT. You’ll lose your login, workouts, wallet, purchases, rankings, posts and messages. This cannot be undone. Download your progress first.</p>
      <p>Sign in within the last 10 minutes. Transfer or disband any clan you lead. Avatars are removed first and may be lost even if the last step fails.</p>
      <label>Type DELETE to confirm<input className={a.secondary} autoComplete="off" disabled={busy}
        value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
      <button className={a.secondary} style={{color:'#ff9faa'}} disabled={busy||phrase!=='DELETE'} onClick={remove}>
        {busy?'Deleting…':'Permanently delete my account'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
