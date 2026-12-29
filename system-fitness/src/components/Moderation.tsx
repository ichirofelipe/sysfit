import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, Ellipsis, Flag, Shield, Trash2 } from 'lucide-react';
import { getSupabaseBrowserClient } from '../lib/supabase';
import { Popup } from './Popup/Popup';
import c from './Popup/Controls.module.css';
import s from './Moderation.module.css';

type Kind = 'post'|'comment'|'message'|'hunter';
type Action = 'block'|'delete'|'report'|'unblock';
type Props = {
  kind:Kind;
  id:string;
  author:string;
  mine?:boolean;
  name:string;
  onDelete?:()=>void;
  onBlock?:()=>void;
};

async function moderate(action:Action,id:string,kind:Kind,reason?:string) {
  const {error}=await getSupabaseBrowserClient().rpc('moderate_content',{payload:{action,id,kind,reason}});
  if(error) throw error;
  if(action==='block'||action==='unblock')window.dispatchEvent(new Event('sysfit:blocks'));
}

export function ModerationMenu({kind,id,author,mine,name,onDelete,onBlock}:Props){
  const [mode,setMode]=useState<'menu'|'report'|'delete'|'block'|'sent'>();
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const close=()=>{if(!busy){setMode(undefined);setError(false);setReason('');}};
  async function submit(action:'delete'|'report'|'block'){
    if(busy)return;
    setBusy(true);
    setError(false);
    try{
      await moderate(action,action==='block'?author:id,kind,reason);
      if(action==='report'){setMode('sent');return;}
      setMode(undefined);
      if(action==='delete')onDelete?.();
      if(action==='block')onBlock?.();
    }catch{setError(true);}
    finally{setBusy(false);}
  }
  const title=mode==='sent'?'Report received':mode==='report'?'Report '+kind:
    mode==='delete'?'Delete '+kind+'?':mode==='block'?'Block hunter?':'Community controls';
  return <span className={s.trigger} onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    <button type="button" className={s.more} onClick={()=>setMode(mine?'delete':kind==='hunter'?'block':'menu')}
      aria-label={kind==='hunter'?'Block hunter':'Open '+kind+' menu'}>
      {kind==='hunter'?<><Ban size={15}/>Block hunter</>:<Ellipsis size={19}/>}
    </button>
    {mode && createPortal(<Popup title={title} icon={<Shield/>} onClose={close}
      footer={<div className={c.actions}>
        <button className={c.secondary} type="button" disabled={busy} onClick={close}>{mode==='sent'?'Done':'Cancel'}</button>
        {(mode==='delete'||mode==='block'||mode==='report') &&
          <button className={c.primary} data-danger={mode!=='report'} type="button"
            disabled={busy || (mode==='report' && !reason)} onClick={()=>void submit(mode)}>
            {busy?'Saving…':mode==='delete'?'Delete permanently':mode==='block'?'Block hunter':'Send report'}
          </button>}
      </div>}>
      <div className={c.choices}>
        {mode==='menu' && <>
          <button type="button" onClick={()=>setMode('report')}><Flag size={18}/>Report {kind}</button>
          <button type="button" onClick={()=>setMode('block')}><Ban size={18}/>Block {name}</button>
        </>}
        {mode==='report' && <>
          <p className={c.description}>Choose a reason. A copy of this {kind} will be kept for private review.</p>
          {['Spam','Harassment','Inappropriate content','Other'].map(label=>
            <button key={label} disabled={busy} type="button" aria-pressed={reason===label} onClick={()=>setReason(label)}>{label}</button>)}
        </>}
        {mode==='sent' && <p role="status" className={c.description}>Your report is in the review queue. The author won’t see who reported it.</p>}
        {mode==='block' && <p className={c.description}>You and {name} will no longer see each other’s posts, comments or chat messages. Both follows will be removed. Clan rosters and standings can still show names. You can unblock in Profile → Manage.</p>}
        {mode==='delete' && <p className={c.description}><Trash2 size={16}/> This removes your {kind}{kind==='post'?' and all its replies and reactions':''} for everyone. You can’t undo this. Reported copies may remain in the private review queue.</p>}
        {error && <p className={s.error} role="alert">Couldn’t save. Check your connection or database version and retry.</p>}
      </div>
    </Popup>,document.body)}
  </span>;
}

type BlockedHunter={id:string;name:string};
export function BlockedHunters(){
  const [rows,setRows]=useState<BlockedHunter[]>();
  const [open,setOpen]=useState(false);
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  async function load(){
    setOpen(true);setBusy(true);setError(false);setRows(undefined);
    try{
      const {data,error}=await getSupabaseBrowserClient().rpc('blocked_hunters');
      if(error)throw error;
      setRows(data??[]);
    }catch{setError(true);}
    finally{setBusy(false);}
  }
  async function unblock(id:string){
    setBusy(true);setError(false);
    try{
      await moderate('unblock',id,'hunter');
      setRows(list=>list?.filter(h=>h.id!==id));
    }catch{setError(true);}
    finally{setBusy(false);}
  }
  return <>
    <button type="button" onClick={()=>void load()}><Ban size={19}/>Blocked hunters</button>
    {open && <Popup title="Blocked hunters" onClose={()=>setOpen(false)} icon={<Ban/>}>
      <div className={c.choices}>
        {busy && <p role="status">Updating…</p>}
        {error && <button type="button" onClick={()=>void load()}>Couldn’t update. Retry</button>}
        {rows?.length===0 && <p className={c.description}>You have no blocked hunters.</p>}
        {!!rows?.length && <p className={c.description}>Unblocking restores visibility. Previous follows stay removed.</p>}
        {rows?.map(h=><button key={h.id} type="button" disabled={busy} onClick={()=>void unblock(h.id)}><strong>{h.name}</strong><span>Unblock</span></button>)}
      </div>
    </Popup>}
  </>;
}
