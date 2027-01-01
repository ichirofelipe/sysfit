import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ArrowLeft, Award, Bell, Dumbbell, Flame, HeartPulse, Sparkles, X } from 'lucide-react';
import type { useInbox } from './useInbox';
import type { SystemNotification } from '../../domain/types';
import { useDemoSkills } from '../../lib/demoHunter';
import { PopupEmpty } from '../../components/Popup/PopupContent';
import a from '../arena/Arena.module.css';
import s from './Inbox.module.css';

const title=(n:SystemNotification)=>n.title ?? n.type.charAt(0).toUpperCase()+n.type.slice(1)+' update';
const icons={mission:Dumbbell,rank:Award,badge:Award,achievement:Award,skill:Sparkles,fatigue:HeartPulse,streak:Flame};

export function Inbox({inbox}:{inbox:ReturnType<typeof useInbox>}) {
  const showSkills=useDemoSkills();
  const {items,busy,error,update,reload}=inbox;
  const [selected,setSelected]=useState<string>();
  const [unread,setUnread]=useState(false);
  const [confirm,setConfirm]=useState(false);
  if(!items)return error?<button className={a.secondary} onClick={reload}>{error} Retry</button>:<p role="status">Loading notifications…</p>;
  const entry=items.find(n=>n.id===selected);
  const visible=items.filter(n=>!unread || !n.read);
  const warning=error && <p role="alert" className={a.danger}>{error}</p>;
  const destinations:Record<string,[string,string]>={
    mission:['/arena','Open Arena'],rank:['/arena?mode=rank','View exam'],badge:['/profile/achievements','View badges'],
    achievement:['/profile/achievements','View achievements'],skill:['/skills','View skills'],fatigue:['/fatigue','Review recovery'],
    streak:['/profile/achievements?view=arena','View Arena achievements'],
  };
  const target=entry && (entry.type!=='skill' || showSkills) && destinations[entry.type];
  if(entry)return <section className={a.stack}>
    <button className={a.back} onClick={()=>setSelected(undefined)}><ArrowLeft/>All notifications</button>
    <span className={a.label}>{entry.type} · {entry.timestamp}</span>
    <h2>{title(entry)}</h2>
    <p>{entry.sub ?? entry.message}</p>
    {entry.detailStats?.map(([name,value])=><div className={a.row} key={name}>{name}<b>{value}</b></div>)}
    {entry.detailBody && <p>{entry.detailBody}</p>}
    {target && <Link className={a.action} to={target[0]}>{target[1]}</Link>}
    {warning}
    <button className={a.secondary} disabled={busy} onClick={()=>update('dismiss',entry.id)}>Dismiss</button>
  </section>;
  if(!items.length)return <PopupEmpty icon={Bell} title="You’re caught up"><img src="/arena/icon-12.webp" width="68" style={{margin:'auto'}} alt=""/>New Arena and rank updates will appear here.</PopupEmpty>;
  return <div className={a.stack}>
    <div className={a.head}>
      <div className={a.choices}>
        <button aria-pressed={!unread} onClick={()=>setUnread(false)}>All</button>
        <button aria-pressed={unread} onClick={()=>setUnread(true)}>Unread · {items.filter(n=>!n.read).length}</button>
      </div>
      <button className={a.back} onClick={()=>setConfirm(!confirm)}>{confirm?'Cancel':'Clear all'}</button>
    </div>
    {confirm && <button className={a.secondary} disabled={busy} onClick={()=>update('clear')}>Dismiss all {items.length} notifications</button>}
    {warning}
    {!visible.length && <p>You’ve read every notification.</p>}
    {visible.map(n=>{
      const Icon=icons[n.type as keyof typeof icons] ?? Bell;
      return <div className={s.item} key={n.id}>
        <button className={s.open} disabled={busy} onClick={()=>{setSelected(n.id);if(!n.read)void update('read',n.id);}}>
          <span><Icon size={20}/></span>
          <span><strong>{title(n)}{!n.read && <i aria-label="Unread"/>}</strong>{n.sub??n.message}<small>{n.timestamp}</small></span>
        </button>
        <button className={s.dismiss} aria-label={'Dismiss '+title(n)} disabled={busy} onClick={()=>update('dismiss',n.id)}><X size={17}/></button>
      </div>;
    })}
  </div>;
}
