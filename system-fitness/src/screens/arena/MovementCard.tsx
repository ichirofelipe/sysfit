import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Check, LockKeyhole } from 'lucide-react';
import { MOVES, type Move } from '../../lib/trials';
import s from './MovementCard.module.css';

const poses={squat:1,push:3,plank:5};

export function MovementArt({move}:{move:Move}){
  return <img src={'/arena/pose-'+poses[move]+'.webp'} alt=""/>;
}

export function MovementCard({title,meta,note,children}:{
  title:string;meta:ReactNode;note:string;children:ReactNode;
}){
  const heading=useId();
  return <section className={s.card} aria-labelledby={heading}>
    <div className={s.header}>
      <h2 id={heading}>{title}</h2>
      <span>{meta}</span>
    </div>
    <p className={s.note}>{note}</p>
    {children}
  </section>;
}

export function MovementLink({move,to,value,blocked,met,children}:{
  move:Move;to:string;value:ReactNode;blocked?:boolean;met?:boolean;children?:ReactNode;
}){
  return <Link className={s.row} data-blocked={blocked} data-met={met && !blocked} to={blocked?'/fatigue/injury':to}>
    <MovementArt move={move}/>
    <span className={s.info}>
      <span className={s.line}>
        <b>{MOVES[move].name}</b>{' '}
        {blocked?<span className={s.paused}>Restricted</span>:<span className={s.value}>{value}</span>}
      </span>{' '}
      {!blocked && children}
    </span>{' '}
    {blocked?<LockKeyhole aria-label="Review movement restrictions"/>:
      met?<Check aria-label="Practice goal met"/>:<Camera aria-hidden/>}
  </Link>;
}
