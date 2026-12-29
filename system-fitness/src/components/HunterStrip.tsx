import { CardFrame } from './CardFrame';
import cardStyle from './CardFrame.module.css';
import { InspectKit, KitIcons } from './HunterKit';
import { pinned } from '../lib/trophies';
import { TrophyTrim } from './TrophyTrim';
import { useEffect,useState } from 'react';
import type { Rank } from '../domain/types';
import { portraits } from '../lib/hunterArt';
import { shopImage } from '../lib/premiumCatalog';
import { publicStyles,type PublicStyle } from '../services/profileIdentity';
import { RankSigil } from './RankSigil/RankSigil';
import { RANK_TITLES } from '../services/supabaseProgression';
import s from './HunterStrip.module.css';

export function HunterStrip({card,name,rank}:{card:PublicStyle;name:string;rank:Rank}){
  const image=(slot:string)=>card.outfit.find(id=>id.startsWith(slot+'-'));
  const bg=image('bg'),frame=image('frame'),sigil=image('sigil');
  return <div className={s.outer}><CardFrame frame={frame}>
  <div className={s.strip} style={{backgroundImage:'url('+(bg?shopImage(bg):'/arena/gate-daily.webp')+')'}}>
    <TrophyTrim pins={card.pins}/>
    {card.hunter_art && <img className={s.art+' '+cardStyle.subject} src={portraits[card.hunter_art]} alt=""/>}
    <span className={s.rank}><RankSigil rank={rank} size={30} animated={false}/>
      {sigil && <img src={shopImage(sigil)} alt=""/>}</span>
    <div className={s.name}><b data-effect={image('name')}>{name}</b><small>{pinned(card.pins)[0]?.title??RANK_TITLES[rank]}</small></div>
    {!!card.kit?.length && <span className={s.kit}><KitIcons items={card.kit}/></span>}
  </div>
  </CardFrame></div>;
}

export function DirectoryStrip({id,name,rank}:{id:string;name:string;rank:Rank}){
  const [card,setCard]=useState<PublicStyle>();
  useEffect(()=>{
    let active=true;
    void publicStyles([id]).then(map=>{if(active)setCard(map.get(id));});
    return ()=>{active=false;};
  },[id]);
  return card?.id===id?<><HunterStrip card={card} name={name} rank={rank}/>
    {card.crest && <small style={{display:'flex',alignItems:'center',gap:8,color:'var(--sky)'}}>
      <img src={'/arena/icon-'+(Number(card.crest.slice(-1))+8)+'.webp'} width="32" alt=""/>
      {card.crest.slice(7,14)} · {['Dawn','Eclipse','Starfall'][Number(card.crest.slice(-1))-1]} crest
    </small>}
    <InspectKit items={card.kit??[]}/></>:null;
}
