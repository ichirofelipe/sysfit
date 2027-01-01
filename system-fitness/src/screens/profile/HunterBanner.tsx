import { CardFrame } from '../../components/CardFrame';
import cardStyle from '../../components/CardFrame.module.css';
import { TrophyTrim } from '../../components/TrophyTrim';
import { pinned } from '../../lib/trophies';
import { useState } from 'react';
import { Heart, Images, Mars, Pencil, UserCheck, UserRound, Users, Venus } from 'lucide-react';
import { RankBadgeImg } from '../../components/RankBadgeImg/RankBadgeImg';
import { HunterIdentityBadge } from '../../components/HunterIdentityBadge/HunterIdentityBadge';
import { shopImage } from '../../lib/premiumCatalog';
import { xpForLevel } from '../../lib/formulas';
import type { ProfileSocialData, SocialTab } from '../../lib/socialTypes';
import { formatSocialCount } from '../../services/supabaseSocialGraph';
import { readProgression } from '../../services/sessionPersistence';
import { setHunterArt, setHunterIcon } from '../../services/arena';
import { useAuthStore } from '../../stores/useAuthStore';
import s from './HunterBanner.module.css';

import { PortraitPicker } from './PortraitPicker';
import { portraits,hunterNames,iconPath,resolveArt,type IconChoice,type ArtChoice } from '../../lib/hunterArt';
const counters=[
  ['followers','Followers',Users],['following','Following',UserCheck],['likes','Likes',Heart],
] as const;

const genderIcons={
  male:{Icon:Mars,label:'Male',color:'#73d9ff'},
  female:{Icon:Venus,label:'Female',color:'#ff94bf'},
  other:{Icon:UserRound,label:'Other',color:'#c5bfef'},
};

type BannerData = {
  pins?:string[];
  art?:ArtChoice;
  icon?:IconChoice;
  showcase?:boolean;
  openPicture?:boolean;
  title:string;
  name:string;
  outfit?:string[];
};

type Props = BannerData & ({
  preview?:false;
  counts:ProfileSocialData['counts'];
  onSocial:(tab:SocialTab)=>void;
  reload:()=>void;
} | { preview:true });

export function HunterBanner(props:Props) {
  const {name,pins,outfit = [],art,preview}=props;
  const title=pinned(pins)[0]?.title??props.title;
  const slot=(key:string)=>outfit.find(id=>id.startsWith(key+'-'));
  const sigil=slot('sigil'), frame=slot('frame'), background=slot('bg'), effect=slot('name');
  const user=useAuthStore(state=>state.currentUser);
  const gender=user?.sex && genderIcons[user.sex];
  const {rank,level,xp}=readProgression();
  const threshold=xpForLevel(level);
  const [choosing,setChoosing]=useState<'banner'|'icon'|undefined>(props.openPicture?'icon':undefined);
  const [selection,setSelection]=useState<ArtChoice>();
  const [iconSelection,setIconSelection]=useState<IconChoice>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const active=resolveArt(selection??art,rank,user?.sex);
  const icon=iconSelection??props.icon;
  const photo=user?.displayMode==='avatar' && user.avatarUrl;
  const picture=photo || (icon==='badge'?undefined:iconPath(resolveArt(icon,rank,user?.sex)));
  function open(slot:'banner'|'icon') {
    setError('');
    setChoosing(slot);
  }
  async function select(next:IconChoice) {
    if(!user || busy || props.preview || !choosing || useAuthStore.getState().currentUser?.id!==user.id)return;
    setBusy(true);
    setError('');
    try {
      if(choosing==='icon') {
        await setHunterIcon(next);
        const owner=useAuthStore.getState().currentUser;
        if(owner?.id!==user.id)return;
        useAuthStore.getState().syncUser({...owner,displayMode:'rank',hunterIcon:next});
        setIconSelection(next);
      } else if(next!=='badge') {
        await setHunterArt(user.id,next);
        setSelection(next);
      }
      setChoosing(undefined);
      props.reload();
    } catch(e) {
      setError(e instanceof Error && /Reach this rank|Unlock this portrait/.test(e.message)
        ?e.message:'Unable to save. Check your connection and the 1.0.8 database upgrade.');
    } finally {setBusy(false);}
  }
  const identity=<>
    {picture?<HunterIdentityBadge rank={rank} displayMode="avatar" avatarUrl={picture} size={34}/>:
      <RankBadgeImg rankKey={rank} size={30}/>}
  </>;
  return <div>
    <CardFrame frame={frame}>
      <section className={s.hero} data-outfit={outfit.join(' ')} data-preview={preview || undefined}>
        <TrophyTrim pins={pins}/>
        {background && <img className={s.backdrop} alt="" src={shopImage(background)} />}
        <img className={background?s.art+' '+cardStyle.subject:s.art} src={portraits[active]} alt={hunterNames[active]}/>
        {!preview && <button className={s.change} onClick={()=>open('banner')} aria-label="Choose hunter artwork" aria-haspopup="dialog" aria-expanded={choosing==='banner'}>
          <Images size={18}/>
        </button>}
        <div className={s.identity}>
          <div className={s.rankRow}>
            {preview?<div className={s.rank}><span className={s.badge}>{identity}</span>Rank {rank}</div>:
              <button className={s.rank} aria-label="Choose profile picture" aria-haspopup="dialog"
                aria-expanded={choosing==='icon'} onClick={()=>open('icon')}>
                <span className={s.badge}>{identity}</span>Rank {rank}<Pencil size={12} aria-hidden/>
              </button>}
            {sigil && <img className={s.sigil} src={shopImage(sigil)} alt="" />}
          </div>
          <div className={s.nameRow}>
            <h1 title={name} data-effect={effect}>{effect && <img className={s.effect} alt="" src={shopImage(effect)} />}{name}</h1>
            {gender && <gender.Icon className={s.gender} color={gender.color} strokeWidth={2.5}
              role="img" aria-label={'Gender · '+gender.label}><title>{gender.label}</title></gender.Icon>}
          </div>
          <div className={s.title} title={title}>{title}</div>
        </div>
        {!props.preview ? <div className={s.stats}>
          {counters.map(([key,label,Icon])=><button key={key} aria-label={label+' '+props.counts[key]} title={label}
            onClick={()=>props.onSocial(key)}><Icon aria-hidden size={15}/>{formatSocialCount(props.counts[key])}</button>)}
        </div> : <div className={s.spacer}/>}
        <div className={s.xp}>
          <div><b>LV. {level}</b><span>{xp} <i>/ {threshold} XP</i></span></div>
          <div className={s.track}><span style={{width:Math.min(100,xp/threshold*100)+'%'}}/></div>
        </div>
      </section>
    </CardFrame>
    {choosing && user && <PortraitPicker userId={user.id} rank={rank} sex={user.sex}
      icon={choosing==='icon'} current={choosing==='icon'?icon:selection??art}
      showcase={!!props.showcase} photo={!!photo && choosing==='icon'} busy={busy}
      close={()=>setChoosing(undefined)} save={select} error={error}/>}
  </div>;
}
