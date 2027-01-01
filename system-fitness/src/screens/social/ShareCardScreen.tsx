import { portraits,crest,resolveArt } from '../../lib/hunterArt';
import { shopImage } from '../../lib/premiumCatalog';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Download, Share2 } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { readDisplayName,readProgression } from '../../services/sessionPersistence';
import { RANK_TITLES } from '../../services/supabaseProgression';
import { useRecord } from '../arena/useRecord';
import s from '../arena/Arena.module.css';

async function makeImage(svg:SVGSVGElement) {
  const image=new Image();
  const copy=svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('style');
  await Promise.all([...copy.querySelectorAll('image')].map(async tag=>{
    const path=tag.getAttribute('href');
    if(!path || !/^\/(?:arena\/|shop\/|hunters\/)?[\w-]+\.webp$/.test(path))throw Error('Unknown artwork');
    const response=await fetch(path);
    if(!response.ok)throw Error('Missing artwork');
    const blob=await response.blob();
    const reader=new FileReader();
    const data=await new Promise<string>((resolve,reject)=>{
      reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob);
    });
    tag.setAttribute('href',data);
  }));
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));
  try {
    image.src=url;
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=1080;
    canvas.height=1350;
    const context=canvas.getContext('2d');
    if(!context) throw Error('Image unavailable');
    context.drawImage(image,0,0,1080,1350);
    const png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!png) throw Error('Image unavailable');
    return new File([png],'sysfit-rank.png',{type:'image/png'});
  } finally {URL.revokeObjectURL(url);}
}

export function ShareCardScreen() {
  const user=useAuthStore(st=>st.currentUser);
  const name=readDisplayName() ?? user?.name ?? 'Hunter';
  const {rank,level}=readProgression();
  const {record,error,reload}=useRecord();
  const portrait=portraits[resolveArt(record?.art,rank,user?.sex)];
  const slot=(key:string)=>record?.outfit.find(id=>id.startsWith(key+'-'));
  const bg=slot('bg'),frame=slot('frame'),sigil=slot('sigil'),fx=slot('name');
  const nameColors:Record<string,string>={
    'name-solar':'#ffecae','name-frost':'#affff5','name-oni':'#ffb6bd',
    'name-brass':'#ffdda4','name-grove':'#b4ffe0','name-tempest':'#cff6ff','name-regent':'#ffe9a3',
  };
  const svg=useRef<SVGSVGElement>(null);
  const [file,setFile]=useState<File>();
  const [notice,setNotice]=useState('');
  const clears=record?.stats?.clears ?? 0;
  const checked=record?.stats?.promotions.includes(rank);
  const status=checked?'Camera-checked rank':rank==='E'?'Starting rank':'Previous rank';
  const text=name+' · SYSFIT Rank '+rank+' · '+status+' · '+clears+' trial clears';
  useEffect(()=>{
    const card=svg.current;
    if(!card || !record || typeof Image.prototype.decode!=='function')return;
    let live=true;
    void makeImage(card).then(result=>{if(live)setFile(result);},()=>{
      if(live)setNotice('Image export unavailable. You can still share your rank card as text.');
    });
    return ()=>{live=false;};
  },[record,text,level,portrait]);

  async function share() {
    try {
      if(navigator.share) {
        const files=file?[file]:[];
        await navigator.share(files.length && navigator.canShare?.({files})?{text,files}:{text});
      } else {
        await navigator.clipboard.writeText(text);
        setNotice('Rank card copied.');
      }
    } catch(e) {
      if(!(e instanceof DOMException && e.name==='AbortError'))setNotice(text);
    }
  }
  function download() {
    if(!file)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download=file.name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  return <main data-hub="" className={s.stage} style={{maxWidth:432}}>
    <div className={s.head}>
      <Link className={s.back} to="/profile?tab=manage"><ChevronLeft/>Profile</Link>
      <h2>Rank card</h2>
    </div>
    {error && <button className={s.secondary} onClick={reload}>{error} Retry</button>}
    {!record && !error && <p role="status">Loading rank card…</p>}
    {record && <>
      <svg ref={svg} role="img" aria-label={text} xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 432 540" width="432" height="540" style={{width:'min(100%,432px)',height:'auto',margin:'auto'}}
        textAnchor="middle" fontFamily="Arial, sans-serif" fill="#edf8ff">
        <defs>
          <linearGradient id="subject">
            <stop offset=".40" stopColor="black"/><stop offset=".54" stopColor="white"/>
          </linearGradient>
          <mask id="foreground"><rect width="432" height="195" fill="url(#subject)"/></mask>
          <radialGradient id="field" cy=".42" r=".69">
            <stop stopColor="#185196"/><stop offset=".63" stopColor="#0b1e40"/><stop offset="1" stopColor="#050d1e"/>
          </radialGradient>
          <linearGradient id="edge" x2="1" y2="1">
            <stop stopColor="#66ecff"/><stop offset=".58" stopColor="#3570ef"/><stop offset="1" stopColor="#71ffde"/>
          </linearGradient>
        </defs>
        <rect width="432" height="540" fill="url(#field)"/>
        {bg && <image href={shopImage(bg)} width="432" height="540" preserveAspectRatio="xMidYMid slice" opacity=".45"/>}
        {frame && <image href={shopImage(frame)} width="432" height="195" preserveAspectRatio="none"/>}
        <g transform={frame?'translate(15 13) scale(.93 .866)':undefined}>
          <rect width="432" height="195" fill="#061530"/>
          {bg && <image href={shopImage(bg)} width="432" height="195" preserveAspectRatio="xMidYMid slice" opacity=".68"/>}
          <image href={portrait} width="432" height="195" preserveAspectRatio="xMidYMid slice"
            mask={bg?'url(#foreground)':undefined}/>
        </g>
        <g textAnchor="start">
          <text x="35" y="65" fontSize="16" letterSpacing="5" fontWeight="bold">SYSFIT</text>
          {fx && <image href={shopImage(fx)} x="24" y="80" width="206" height="48" preserveAspectRatio="none" opacity=".55"/>}
          <text fill={nameColors[fx??'']??'#edf8ff'} x="35" y="112" fontSize={Math.min(25,223/name.length)} textLength={name.length>12?182:undefined} lengthAdjust="spacingAndGlyphs" fontWeight="bold">{name}</text>
        </g>
        <image href={crest(rank)} x="130" y="199" width="172" height="172"/>
        {sigil && <image href={shopImage(sigil)} x="35" y="129" width="47" height="47"/>}
        <text x="216" y="287" dominantBaseline="central" fontSize={rank.length===3?30:rank.length===2?42:55} fontWeight="bold">{rank==='Monarch'?'M':rank}</text>
        <text x="216" y="396" fontSize="24" fontWeight="bold">{RANK_TITLES[rank]}</text>
        <text x="216" y="422" fontSize="14" fill="#75efd4">{status}</text>
        <path d="M52 449H380M216 464V501" stroke="#335377"/>
        <text x="130" y="490" fontSize="17">Level {level}</text>
        <text x="302" y="490" fontSize="17">{clears} trial {clears===1?'clear':'clears'}</text>
      </svg>
      <div className={s.split}>
        <button className={s.action} onClick={()=>void share()}><Share2/>{typeof navigator.share==='function'?'Share rank card':'Copy rank card'}</button>
        {file && <button className={s.secondary} onClick={download}><Download/>Save PNG</button>}
      </div>
      {notice && <p role="status">{notice}</p>}
    </>}
  </main>;
}
