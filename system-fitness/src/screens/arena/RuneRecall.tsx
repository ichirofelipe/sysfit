import { useEffect, useEffectEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CircleHelp, Coins, Hammer, Play, RotateCcw, Trophy } from 'lucide-react';
import { Hub } from '../../components/Hub/Hub';
import { Popup } from '../../components/Popup/Popup';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import { RuneGlyph } from './RuneGlyph';
import s from './RuneRecall.module.css';

const runes=['Flame','Frost','Storm','Moon'];
const firstLength=3;
const rounds=6;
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
  const [help,setHelp]=useState(false);
  const [miss,setMiss]=useState('');
  const pattern=round?.pattern;
  const count=pattern?.length??0;
  const active=phase==='show' && beat%2===1?pattern?.[(beat-1)/2]:undefined;
  const watching=phase==='show';
  const ready=phase==='ready';
  const entering=phase==='repeat';
  const result=ready && round?.success!=null;
  const cleared=result && round?.success;
  const finished=cleared && !pattern;
  const size=result?answer.length:count||firstLength;
  const level=size-firstLength+1;

  useEffect(()=>{
    if(phase!=='loading')return;
    let live=true;
    void request(owner,'view').then(data=>{
      if(live){setRound(data);setPhase('ready');}
    },reason=>{if(live){setError(reason.message);setPhase('error');}});
    return ()=>{live=false;};
  },[owner,phase]);

  useEffect(()=>{
    if(!watching)return;
    const handle=window.setTimeout(()=>{
      if(beat===count*2)setPhase('repeat');
      else setBeat(beat+1);
    },beat%2?(slow?1150:620):beat===0?550:260);
    return ()=>window.clearTimeout(handle);
  },[watching,count,beat,slow]);

  function show(){
    setBeat(0);setAnswer([]);setPhase('show');
  }
  async function play(input?:number[]){
    setPhase('saving');
    if(!input)setAnswer([]);
    try{
      const next=await request(owner,input?'check':'start',round?.ticket,input);
      if(input && pattern && next.success===false){
        const step=pattern.findIndex((v,i)=>v!==input[i]);
        setMiss(step<0?'Try the sequence again.':'Step '+(step+1)+' needed '+runes[pattern[step]]+'. You tapped '+runes[input[step]]+'.');
      }
      setRound(next);
      if(input)setPhase('ready');
      else show();
    }catch(e){
      setError(e instanceof Error?e.message:'Connection lost. Refresh to check your score.');
      setPhase('error');
    }
  }
  function tap(value:number){
    if(!entering || answer.length>=count)return;
    const next=[...answer,value];
    setAnswer(next);
    if(next.length===count)void play(next);
  }
  const onKey=useEffectEvent((event:KeyboardEvent)=>{
    if(event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
      (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable],dialog')) ||
      document.querySelector('dialog[open]'))return;
    if(/^[1-4]$/.test(event.key))tap(Number(event.key)-1);
  });
  useEffect(()=>{
    if(!entering)return;
    document.addEventListener('keydown',onKey);
    return ()=>document.removeEventListener('keydown',onKey);
  },[entering]);

  const title=phase==='loading'?'Loading…':phase==='saving'?(answer.length?'Checking…':'Get ready…'):
    phase==='error'?'Round paused':watching?'Watch the runes':entering?'Your turn':
    finished?'All six cleared!':cleared?'Sequence cleared':result?'Sequence missed':
    pattern?'Resume your run':'Watch, then repeat';
  const playLabel=pattern?(cleared?'Next round':'Resume round'):result?'Play again':'Play';
  const ActionIcon=pattern && cleared?ArrowRight:result?RotateCcw:Play;
  const rewardAvailable=(round?.earned??0)<level*5;
  const hint=watching?(active===undefined?(beat===0?'Get ready…':'\u00a0'):runes[active]):
    entering?'Tap the runes in the same order.':
    cleared?(finished?'Run complete':count+' runes next'):
    result?miss:ready?size+' runes · '+(rewardAvailable?'5 Gold on first clear':'Gold already earned'):'\u00a0';

  return <Hub>
    <div className={s.game}>
      <div className={s.title}>
        <Link to="/arena?group=dungeons" aria-label="Back"><ArrowLeft size={20}/></Link>
        <h1>Rune Recall</h1>
        <button type="button" aria-label="How to play" disabled={!ready} onClick={()=>setHelp(true)}><CircleHelp size={21}/></button>
      </div>
      <div className={s.stats}>
        <span><Coins size={17}/>{round?.earned??'–'} / 30 Gold today</span>
        <span><Trophy size={16}/>Best · {round?.best??'–'} / 8</span>
      </div>
      <section className={s.board} data-phase={phase} aria-label="Rune board">
        <div className={s.progress}>
          <span>Round {level} / {rounds}</span>
          <div aria-hidden="true">{Array.from({length:rounds},(_,i)=>
            <i key={i} data-state={i+1<level || (cleared && i+1===level)?'clear':i+1===level?'current':'pending'}/>
          )}</div>
        </div>
        <div className={s.header}>
          <h2 aria-live="polite" data-state={cleared?'clear':result?'miss':undefined}>{title}</h2>
          <div data-rune={active} className={s.hint} aria-live="polite" aria-atomic="true">
            {cleared && <strong><Check size={15}/>{round.prize?'+'+round.prize+' Gold':'Already earned'}</strong>}
            <span>{hint}</span>
            {entering && <span className={s.sr}>{answer.length} of {size} entered</span>}
          </div>
        </div>
        <div className={s.grid}>
          {runes.map((name,i)=><button type="button" key={name} aria-label={name} data-rune={i} data-lit={active===i}
            aria-keyshortcuts={String(i+1)} disabled={!entering} onClick={()=>tap(i)}>
            <span className={s.seal} aria-hidden="true">
              <span className={s.orbit}/>
              <span className={s.glyph} key={answer.at(-1)===i?answer.length:0} data-tap={entering && answer.at(-1)===i}>
                <RuneGlyph value={i}/>
              </span>
            </span>
            <b>{name}</b><kbd aria-hidden="true">{i+1}</kbd>
          </button>)}
        </div>
        {phase==='error'?<>
          <p role="alert">{error}</p>
          <button className={s.primary} onClick={()=>{setAnswer([]);setPhase('loading');}}><RotateCcw size={18}/>Refresh</button>
        </>:ready?
          <button className={s.primary} onClick={()=>pattern?show():void play()}>
            <ActionIcon size={19} fill={ActionIcon===Play?'currentColor':'none'}/>{playLabel}
          </button>:
          <div className={s.sequence} aria-label={entering?answer.length+' of '+size+' entered':'Playback progress'} role="group">
            {Array.from({length:size},(_,i)=>{
              const value=answer[i];
              const current=watching?active!=null && i===(beat-1)/2:entering && i===answer.length;
              return <span key={i} data-current={current} data-rune={value} data-past={watching && i<Math.floor(beat/2)}>
                {value!=null?<><RuneGlyph value={value}/><span className={s.sr}>{runes[value]}</span></>:<i/>}
              </span>;
            })}
          </div>}
      </section>
      <div className={s.options}>
        <label><input type="checkbox" checked={slow} disabled={!ready} onChange={e=>setSlow(e.target.checked)}/>Slow playback</label>
        <Link to="/store/forge"><Hammer size={16}/>Hunter forge</Link>
      </div>
    </div>
    {help && <Popup title="How to play" eyebrow="Rune Recall" artwork="/arena/gate-daily.webp" onClose={()=>setHelp(false)}>
      <div className={s.guide}>
        <p>Watch the runes light up. When it’s your turn, tap them in the same order. A rune can appear twice in a row.</p>
        <p>Start with 3 runes. Each round is one rune longer, up to 8 in the final round. A miss returns you to round one. You keep your Gold.</p>
        <p>Earn 5 Gold on your first clear of each round today, up to 30 Gold. Rewards reset at midnight UTC+8.</p>
        <p>Use slow playback for longer cues. On a keyboard, press 1–4 in reading order.</p>
      </div>
    </Popup>}
  </Hub>;
}
