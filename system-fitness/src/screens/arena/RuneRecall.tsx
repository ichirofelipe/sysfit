import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coins, Flame, Moon, Snowflake, Trophy, Zap } from 'lucide-react';
import { Subpage } from '../../components/Hub/Hub';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import s from './RuneRecall.module.css';

const runes=[['Flame',Flame],['Frost',Snowflake],['Storm',Zap],['Moon',Moon]] as const;
type Round={earned:number; best:number; pattern:number[]|null; ticket:string|null; success:boolean|null; prize:number};
type Phase='loading'|'ready'|'show'|'repeat'|'saving'|'error';

async function request(owner:string,action:'view'|'start'|'check',ticket?:string|null,answer?:number[]){
  const {data,error}=await getSupabaseBrowserClient().rpc('rune_recall',{payload:{owner,action,ticket,answer}});
  if(error||!data)throw new Error(error?.message.includes('rune_recall')?'Rune Recall needs the latest database update.':
    error?.message??'Unable to confirm this round.');
  return data as Round;
}

export function RuneRecall(){
  const owner=useAuthStore(st=>st.currentUser?.id);
  return owner?<Game key={owner} owner={owner}/>:null;
}

function Game({owner}:{owner:string}){
  const [round,setRound]=useState<Round>();
  const [phase,setPhase]=useState<Phase>('loading');
  const [beat,setBeat]=useState(0);
  const [answer,setAnswer]=useState<number[]>([]);
  const [error,setError]=useState('');
  const [slow,setSlow]=useState(false);
  const pattern=round?.pattern;
  const count=pattern?.length??0;
  const active=phase==='show' && beat%2===1?pattern?.[(beat-1)/2]:undefined;

  useEffect(()=>{
    if(phase!=='loading')return;
    let live=true;
    void request(owner,'view').then(data=>{
      if(live){setRound(data);setPhase('ready');}
    },reason=>{if(live){setError(reason.message);setPhase('error');}});
    return ()=>{live=false;};
  },[owner,phase]);

  useEffect(()=>{
    if(phase!=='show')return;
    const handle=window.setTimeout(()=>{
      if(beat===count*2)setPhase('repeat');
      else setBeat(beat+1);
    },beat%2?(slow?1150:620):beat===0?550:260);
    return ()=>window.clearTimeout(handle);
  },[phase,count,beat,slow]);

  function show(){
    setBeat(0);setAnswer([]);setPhase('show');
  }
  async function play(input?:number[]){
    setPhase('saving');
    try{
      const next=await request(owner,input?'check':'start',round?.ticket,input);
      setRound(next);
      if(input)setPhase('ready');
      else show();
    }catch(e){
      setError(e instanceof Error?e.message:'Connection lost. Refresh to check your score.');
      setPhase('error');
    }
  }
  function tap(value:number){
    if(phase!=='repeat'||answer.length>=count)return;
    const next=[...answer,value];
    setAnswer(next);
    if(next.length===count)void play(next);
  }

  const title=phase==='loading'?'Loading…':phase==='saving'?'Checking…':phase==='error'?'Round paused':
    phase==='show'?'Watch the runes':phase==='repeat'?'Your turn':
    round?.success===false?'Sequence missed':round?.success?(pattern?'Sequence cleared':'All six cleared!'):
    pattern?'Resume your run':'Ready to play?';
  return <Subpage title="Rune Recall" back="/arena?group=dungeons">
    <div className={s.game}>
      <div className={s.stats}>
        <span><Coins size={17}/>{round?.earned??'–'} / 30 Gold today</span>
        <span><Trophy size={16}/>Best · {round?.best??'–'} / 8</span>
      </div>
      <div className={s.board}>
        <div className={s.header} role="status" aria-live="polite">
          <small>{pattern?'Round '+(count-2)+' / 6':'Hunter arcade'}</small>
          <h2>{title}</h2>
          {phase==='show'?<strong>{active===undefined?'·':runes[active][0]}</strong>:
            phase==='repeat'?<strong>{answer.length} / {count} tapped</strong>:
            phase==='ready' && round?.prize?<strong>+{round.prize} Gold</strong>:
            <span>{pattern?count+' runes':'Watch, then repeat the order.'}</span>}
        </div>
        <div className={s.grid}>
          {runes.map(([name,Icon],i)=><button key={name} aria-label={name} data-lit={active===i}
            disabled={phase!=='repeat'} onClick={()=>tap(i)}><Icon size={40}/>{name}</button>)}
        </div>
        {phase==='ready' && <>
          <label><input type="checkbox" checked={slow} onChange={e=>setSlow(e.target.checked)}/> Slow playback</label>
          <button className={s.primary} onClick={()=>pattern?show():void play()}>
            {pattern?(round?.success?'Next round':'Resume round'):round?.success===null?'Play':'Play again'}
          </button></>}
        {phase==='repeat' && <div className={s.sequence}>{answer.map((v,i)=>{
          const Icon=runes[v][1];
          return <Icon key={i} size={20} aria-label={runes[v][0]}/>;
        })}</div>}
        {phase==='error' && <><p role="alert">{error}</p><button className={s.primary} onClick={()=>setPhase('loading')}>Refresh</button></>}
      </div>
      <p>Earn 5 Gold the first time you clear each round today. A miss restarts at three runes. Keep your Gold and try again. Rewards reset at midnight UTC+8.</p>
      <Link to="/store/forge">Visit the Hunter forge →</Link>
    </div>
  </Subpage>;
}
