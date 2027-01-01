import { UserRound } from 'lucide-react';
import type { Rank, UserProfile } from '../domain/types';
import { iconPath, rankArt } from '../lib/hunterArt';
import s from './HunterGender.module.css';

type Props = {
  rank: Rank;
  value?: UserProfile['sex'];
  onChange: (value: UserProfile['sex']) => void;
};

export function HunterGender({rank, value, onChange}:Props) {
  return <div className={s.group} role="group" aria-label="Gender">
    <span>Gender</span>
    <div className={s.options}>
      {(['male','female','other'] as const).map(option=>
        <button key={option} type="button" aria-pressed={option===value} onClick={()=>onChange(option)}>
          {option==='other'?<UserRound aria-hidden size={20}/>:
            <img alt="" src={iconPath(rankArt(rank, option))}/>}
          {option==='male'?'Male':option==='female'?'Female':'Other'}
        </button>)}
    </div>
  </div>;
}
