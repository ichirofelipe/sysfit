import { useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bell, MessageCircleMore, ShoppingBag } from 'lucide-react';
import { readProgression } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import { iconPath,resolveArt } from '../../lib/hunterArt';
import { RankBadgeImg } from '../RankBadgeImg/RankBadgeImg';
import { BottomNav } from '../BottomNav/BottomNav';
import s from './Hub.module.css';

export function Brand() {
  return <span className={s.brand}>
    <svg width="35" height="34" viewBox="0 0 36 34" fill="none" aria-hidden>
      <path d="M10 2H36L30 9H14L11 13H27L21 20H0L5 13Z" fill="#67dcff"/>
      <path d="M26 32H0L6 25H22L25 21H14L20 14H36L31 21Z" fill="#398cff"/>
    </svg>
    <span>SYS<b>FIT</b></span>
  </span>;
}

export function Hub({ children, showNotifications = true, onNotifications, unread }: {
  children: ReactNode; showNotifications?: boolean; onNotifications?: () => void; unread?: boolean;
}) {
  const {rank}=readProgression();
  const chat=rank!=='E';
  const user=useAuthStore(state=>state.currentUser);
  const [failedPhoto,setFailedPhoto]=useState<string>();
  const photo=user?.displayMode==='avatar' && user.avatarUrl!==failedPhoto?user.avatarUrl:undefined;
  const icon=user?.hunterIcon==='badge'?undefined:iconPath(resolveArt(user?.hunterIcon,rank,user?.sex));
  return <div data-hub="" className={s.hub}>
    <header className={s.header}>
      <div className={s.bar}>
        <Link to="/profile" aria-label="Open my profile" className={s.profile}>
          {photo?<img key={photo} src={photo} alt="" onError={()=>setFailedPhoto(photo)}/>:
            icon?<img src={icon} alt=""/>:
            <RankBadgeImg rankKey={rank} size={38}/>}
        </Link>
        <BottomNav inline />
        <div className={s.tools}>
          {chat && <button aria-label="Open chat" onClick={() => window.dispatchEvent(new Event('sysfit:chat'))}>
            <MessageCircleMore size={20} />
          </button>}
          {onNotifications ? <button className={s.bell} aria-label="Notifications" onClick={onNotifications}><Bell size={20}/>{unread && <i/>}</button> : showNotifications && <Link to="/notifications" aria-label="Notifications"><Bell size={20} /></Link>}
          <Link to="/store" aria-label="Hunter store"><ShoppingBag size={20} /></Link>
        </div>
      </div>
    </header>
    <main className={s.main}>{children}</main>
  </div>;
}

export function Subpage({ title, back, children }: { title:string; back:string; children:ReactNode }) {
  return <Hub><div className={s.subpage}>
    <div className={s.heading}><Link to={back} aria-label="Back"><ArrowLeft size={20}/></Link><h1>{title}</h1></div>
    {children}
  </div></Hub>;
}
