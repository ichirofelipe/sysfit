import { pinned } from '../lib/trophies';
import s from './TrophyTrim.module.css';

export function TrophyTrim({pins}:{pins?:string[]}){
  const awards=pinned(pins);
  if(!awards.length)return null;
  return <div className={s.trim} style={{color:awards[0].color}}>
    {awards.map(t=><img key={t.id} alt={t.title} src={t.image}/>)}
  </div>;
}
