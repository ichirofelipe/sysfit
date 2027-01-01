import { boons } from '../../services/hunterAssessment';
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Backpack, ChevronRight, Crown, KeyRound, Lock, Shield, Sword, Swords, Trophy } from 'lucide-react';
import { Popup } from '../../components/Popup/Popup';
import { gate, hunterRanks } from '../../lib/hunterArt';
import { CombatBonuses } from '../../components/HunterKit';
import { TokenIcon, TokenReward } from '../../components/HunterTokens';
import { describePerks } from '../../lib/mechanicalSkills';
import { useDemoSkills } from '../../lib/demoHunter';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';
import { blockLabels, defensePosition, enemies, gates, meterPosition, powers, type Fight, type GateData } from '../../lib/dungeon';
import { syncSupabasePlayerCompatibilityState } from '../../services/supabasePlayerState';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import s from './DungeonGates.module.css';

type Command='view'|'start'|'advance'|'move'|'defend'|'leave';
async function request(owner:string,action:Command,tier?:number,nonce?:string,move?:string){
  const sent=performance.now();
  const {data,error}=await getSupabaseBrowserClient().rpc('dungeon_gate',{payload:{owner,combat:5,action,tier,nonce,move}});
  if(error||!data)throw Error((error?.message.includes('dungeon_gate')||error?.message.includes('Update SYSFIT'))?'Install the Phase 73 database update to play.':
    error?.message??'Unable to sync this gate.');
  if(data.combat!==5 || typeof data.provisional!=='boolean')throw Error('Install the Phase 73 database update to play.');
  // Predict marker position when the next tap reaches the server. Only the server grades it.
  return {...data as GateData,origin:sent-data.elapsed};
}

function TimingBar({fight,origin,busy}:{fight:Fight;origin:number;busy:boolean}){
  const marker=useRef<HTMLSpanElement>(null);
  const clock=useRef<HTMLDivElement>(null);
  const defense=fight.defense;
  useEffect(()=>{
    if(busy)return;
    let frame=0;
    function tick(){
      const elapsed=performance.now()-origin;
      if(clock.current){
        const remaining=Math.max(0,fight.attackLimit-elapsed);
        clock.current.style.setProperty('--remaining',100*remaining/fight.attackLimit+'%');
        clock.current.dataset.urgent=String(remaining<1400);
        clock.current.lastElementChild!.textContent=(remaining/1000).toFixed(1)+'s';
      }
      const blade=marker.current;
      if(blade){
        blade.style.left=(defense?defensePosition(elapsed,defense,fight.intent):meterPosition(elapsed,fight.span,fight.path))+'%';
        if(defense){
          const offset=elapsed-defense.impact;
          const state=Math.abs(offset)<=defense.perfect?'perfect':Math.abs(offset)<=defense.radius?'block':offset>0?'late':'focus';
          const track=blade.parentElement;
          if(track && track.dataset.cue!==state)track.dataset.cue=state;
        }
      }
      frame=requestAnimationFrame(tick);
    }
    tick();
    return ()=>cancelAnimationFrame(frame);
  },[origin,fight.span,fight.intent,fight.path,fight.attackLimit,busy,defense]);
  const extent=defense?defense.extent??16:fight.outerZone;
  const ratio=defense?defense.perfect/defense.radius:fight.goldZone/extent;
  return <>
    {defense?<div className={s.cue}><span>Blue · Dodge</span><b>Gold · Parry</b></div>:
      <div ref={clock} role="timer" aria-label="Attack time remaining" className={s.clock}>
        <span>Attack{fight.hunterHits>1?' '+fight.swing+'/'+fight.hunterHits:''}</span><i/><b/>
      </div>}
    <div className={s.track} data-defense={!!defense} data-reverse={defense?.reverse}
    aria-label={defense?'Defend when the blade reaches the gold zone':'Time your action when the marker crosses the glowing zone'}>
    <div className={s.window} style={{left:(defense?68:fight.target)+'%',width:extent*2+'%'}}>
      <i style={{width:100*ratio+'%'}}/>
    </div>
    <span ref={marker}>{defense && <Sword size={16}/>}</span>
  </div></>;
}

function CombatLog({fight}:{fight:Fight}){
  const {defense}=fight;
  const hit=fight.timedOut?<b>Time up · Turn lost</b>:fight.grade===0?<b>Miss · 0 damage</b>:
    <><b>{fight.empowered?'Power attack ×2':fight.grade===2?'Full hit':'Half hit'}</b> · {fight.empowered?'':fight.events}{fight.damage} dealt</>;
  return <div className={s.log} role="status">
    {defense && defense.index>1 && fight.block?<><b>{blockLabels[fight.block]}</b> · {fight.taken} taken so far<strong>{fight.counter?'Counter ready · ':''}Watch the other side</strong></>
      :defense?<>{hit}<strong>{defense.count>1?'Defend each of '+defense.count+' hits':'Tap Defend as the blade enters the zone'}</strong></>
      :fight.swing>1?<>{hit}<strong>Strike again · {fight.hunterHits-fight.swing+1} left</strong></>
      :fight.block?<><b>{blockLabels[fight.block]}</b> · {fight.taken} taken
        <strong>{fight.effects}{fight.counter?'Power attack · Gold deals 2×':'Your turn'}</strong></>
      :<>Gold · Full hit / Blue · Half hit<strong>Attack before time runs out.</strong></>}
  </div>;
}

function Bar({value,max}:{value:number;max:number}){
  return <div className={s.bar}><div style={{width:100*value/max+'%'}}/></div>;
}

export function DungeonGates(){
  const owner=useAuthStore(st=>st.currentUser?.id);
  return owner?<Dungeon key={owner} owner={owner}/>:null;
}

function Dungeon({owner}:{owner:string}){
  const showSkills=useDemoSkills();
  const [data,setData]=useState<Awaited<ReturnType<typeof request>>>();
  const [pick,setPick]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [summary,setSummary]=useState(false);
  const [leaving,setLeaving]=useState(false);
  const [help,setHelp]=useState(false);
  const pending=useRef(false);
  const nextTap=useRef(0);
  const fight=data?.fight;
  const skillBonuses=data?.skills && describePerks(data.skills);
  const active=fight?.status==='active';
  const defense=fight?.defense;
  const [impact,setImpact]=useState<'miss'|'attack'|'parry'|'hurt'|'block'|'shield'|'dodge'>();
  const onTimeout=useEffectEvent(()=>void send('view'));

  // The server resolves the active deadline, including on a reload or app resume.
  useEffect(()=>{
    if(!active || !fight.boss || !data || busy || error)return;
    const limit=defense?defense.impact+defense.radius:fight.attackLimit;
    const delay=data.origin+limit+70-performance.now();
    const timer=window.setTimeout(()=>onTimeout(),Math.max(0,delay));
    function resume(){
      if(document.visibilityState==='visible')onTimeout();
    }
    document.addEventListener('visibilitychange',resume);
    return ()=>{
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',resume);
    };
  },[active,fight,defense,data,busy,error]);
  const highest=data?hunterRanks.indexOf(data.rank):0;
  const tier=fight && (active||summary)?fight.tier:pick;
  const room=gates[tier];
  const lineup=enemies(tier);
  const bossSpeed=data?.scouting?.[tier*3+2]?.[1];
  // One more than half prevents a second strike even on the fastest wave.
  const singleHitSpeed=bossSpeed && Math.floor(bossSpeed/2)+1;
  const wave=fight && (active||summary)?fight.wave??2:2;
  const enemy=lineup[wave];
  const between=active && fight.boss===0 && wave<2;
  const higher=active?fight.higher:pick>highest;
  const locked=pick>highest+1;

  useEffect(()=>{
    let current=true;
    request(owner,'view').then(next=>{
      if(!current)return;
      setData(next);
      if(next.expired){
        setSummary(next.fight?.status==='lost');
        setImpact(next.fight?.timedOut && next.fight.defense?.index===1?'miss':next.fight?.lastTaken?'hurt':undefined);
      }
      setPick(next.fight?.tier??hunterRanks.indexOf(next.rank));
    },e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[owner]);

  async function send(cmd:Command,move?:string){
    if(pending.current || ((cmd==='move'||cmd==='defend') && performance.now()<nextTap.current))return;
    pending.current=true;
    setBusy(true);setError('');setLeaving(false);setHelp(false);
    try{
      const next=await request(owner,cmd,pick,fight?.nonce,move);
      setData(next);
      const result=next.fight;
      // Ignore the second tap of a double-tap when the controls switch sides.
      if(result && (cmd==='move'||cmd==='defend'))nextTap.current=performance.now()+Math.min(180,result.span*.15);
      const attacked=result && !result.block && result.grade!=null;
      setImpact(attacked && result.grade===0?'miss':attacked?'attack':
        result?.block==='perfect'?'parry':result?.block==='good'?'block':
        result?.block==='shield'?'shield':result?.block==='dodge'?'dodge':result?.lastTaken?'hurt':undefined);
      if(next.fight?.loot && useAuthStore.getState().currentUser?.id===owner){
        void syncSupabasePlayerCompatibilityState(owner).catch(()=>setError('Gold saved. Sync to refresh your balance.'));
      }
      setSummary(cmd!=='leave' && !!next.fight && next.fight.status!=='active');
      if(next.fight)setPick(next.fight.tier);
      if(cmd==='start'||cmd==='advance'||next.fight?.status!=='active')window.scrollTo({top:0,behavior:'instant'});
    }catch(e){setError(e instanceof Error?e.message:'Check your connection.');}
    finally{pending.current=false;setBusy(false);}
  }
  const incoming=fight?Math.max(0,Math.round(fight.hit*(1-(fight.resistance??0)))-(fight.guard??0)):0;
  const traits=[
    'Parry in the gold zone to power up your next attack.',
    'Bloodfang heals on Crush. Dodge or parry to stop it.',
    'A 12 HP shade absorbs damage at half health.',
    'Watch for feints and check how many hits are coming.',
    'Break through the shade that appears at half health.',
    'The Seraph deals 6 more damage on a Feint.',
    'Crush deals 10 more damage below half hunter health.',
    'The dragon strikes twice as hard on enraged Strikes.',
    'The King steals health on unguarded Crush hits.',
  ];
  const companion=fight?.buddy?powers[fight.buddy]:undefined;
  const AttackIcon=fight?.counter?Swords:Sword;
  return <main data-hub="" className={s.battle}>
    <div className={s.stage} style={{'--tone':room.color,'--scene':'url('+gate(room.rank)+')'} as CSSProperties}>
      <div className={s.head}>
        <Link to="/arena?group=dungeons"><ArrowLeft size={17}/> Dungeons</Link>
        <h1>Dungeon Gates</h1>
        <button disabled={busy||(active&&!between)} onClick={()=>setHelp(true)}>Rules</button>
      </div>
      {error && <div className={s.error} role="alert">{error}
        <button onClick={()=>void send('view')} disabled={busy}>Sync fight</button>
      </div>}
      {!data && !error && <p role="status">Opening the gate…</p>}
      {data && <section className={s.panel} aria-busy={busy} data-defense={!!defense}
        data-impact={active||summary?impact:undefined} data-move={fight?.empowered?'power':fight?.attackType}>
        {impact && impact!=='miss' && (active||summary) && <div key={fight?.nonce} className={s.flash} aria-hidden/>}
        <div className={s.scene}>
          <div className={s.row}>
            <span className={s.label}>{room.rank} · {active && fight.wave!=null?'Wave '+(wave+1)+'/3 · '+enemy.role:room.zone}{active && higher?' ↑':''}</span>
            {active?<b>Turn {between?fight.turn-1:fight.turn}</b>:<span className={s.key}><KeyRound size={15}/> {data.keys}</span>}
          </div>
          <div className={s.row}><h2>{enemy.name}</h2>
            {active && <b>{fight.boss} / {fight.maxBoss}</b>}</div>
          {active && <Bar value={fight.boss} max={fight.maxBoss}/>}
          <div className={s.enemy} data-live={active}>
            <img key={active?fight.nonce:enemy.art} src={enemy.art} alt={enemy.name}/>
            {active && impact==='hurt' && <span key={fight.nonce+'-loss'} className={s.injury}>−{fight.lastTaken} HP</span>}
            {!!fight?.shade && active && <span className={s.shade}>Shade · {fight.shade} HP</span>}
            {active && impact==='miss' && <span className={s.hit}>Miss</span>}
            {(active||summary) && (impact==='attack'||impact==='shield') && <>
              <i className={s.slash} key={'cut'+fight?.nonce} aria-hidden/>
              <span key={fight?.nonce+'-damage'} className={s.hit}>−{fight?.damage}</span>
            </>}
            {impact && impact!=='attack' && impact!=='hurt' && (active||summary) && fight?.block &&
              <span className={s.reaction} key={fight.nonce+'-reaction'}><Shield size={24}/>{blockLabels[fight.block]}</span>}
          </div>
          {active?<div className={s.intent}>
            {between?'Wave cleared':<>
              {defense?(defense.count>1?'Hit '+defense.index+'/'+defense.count:'Incoming'):
                wave===2 && fight.boss<=fight.maxBoss/2?'Enraged':''}
              {' '+fight.intent}
              <b>{defense?defense.hit:fight.enemyHits>1?fight.enemyHits+' × '+incoming:incoming} damage</b>
            </>}
          </div>:!summary && <div className={s.intent}><Trophy size={14}/>
            {data.records[pick]?'Best · '+data.records[pick]+' turns':data.soloRecords[pick]?'Solo best · '+data.soloRecords[pick]+' turns':'No clear yet'}
          </div>}
        </div>
        {between?<div className={s.body}>
          <div className={s.result} role="status">
            <span className={s.label}>Wave {wave+2} / 3 · {lineup[wave+1].role}</span>
            <h2>{lineup[wave+1].name}</h2>
            <p>Carry over · {fight.hp} / {fight.maxHp} HP</p>
          </div>
          <button className={s.primary} disabled={busy||!!error} onClick={()=>void send('advance')}>
            {wave===1?'Face boss':'Face elite'} <ChevronRight size={18}/>
          </button>
          <button className={s.quit} disabled={busy} onClick={()=>setLeaving(true)}>Retreat</button>
        </div>:active?<div className={s.body}>
          <div className={s.status}>
            <div><div className={s.row}>Hunter <b>{fight.hp} / {fight.maxHp}</b></div><Bar value={fight.hp} max={fight.maxHp}/></div>
          </div>
          {fight.speed!=null && <div className={s.speed}>
            <span data-advantage={fight.hunterHits>1}>You{fight.hunterHits>1?' ×'+fight.hunterHits:''} · {fight.speed} SPD / {fight.agility} AGI</span>
            <span data-fast={fight.enemyHits>1}>Foe{fight.enemyHits>1?' ×'+fight.enemyHits:''} · {fight.enemySpeed} SPD / {fight.enemyAgility} AGI</span>
          </div>}
          <CombatLog fight={fight}/>
          <TimingBar key={fight.nonce} fight={fight} busy={busy} origin={data.origin}/>
          {defense?<button className={s.defend} aria-label="Defend" disabled={busy||!!error}
            onClick={()=>void send('defend')}>
            <Shield size={32} strokeWidth={2.3}/>
            <span>Defend{defense.count>1?' '+defense.index+'/'+defense.count:''}<small aria-hidden="true"/></span>
          </button>:<div className={s.buttons}>
            <button data-action="attack" data-power={fight.counter} disabled={busy||!!error}
              onClick={()=>void send('move','attack')}>
              <AttackIcon size={23}/>{fight.counter?'Power attack':'Attack'}
              <small>{fight.counter?'Gold ×2':'Gold ×1'} · Blue ½</small>
            </button>
          </div>}
          <div className={s.row}>
            <small>{fight.rewarded?'30 Gold on victory':'Practice'}{companion && ' · '+companion.split(' · ')[0]+(fight.petCd?' in '+fight.petCd:' ready')}{fight.chill?' · Slowed':''}{fight.poison?' · Venom ×'+fight.poison:''}</small>
            <button disabled={busy||!!defense} onClick={()=>setLeaving(true)}>Retreat</button>
          </div>
        </div>:summary && fight?<div className={s.body}>
          <div className={s.result} role="status">
            <Crown size={25}/><h2>{fight.status==='won'?'Gate cleared':'Defeated'}</h2>
            <b>{fight.turn-1} turns · {fight.loot?'+'+fight.loot+' Gold':fight.rewarded?'Key retained':'Practice'}</b>
            {!!fight.loot && <TokenReward source="dungeon" eventId={fight.nonce}/>}
            <div className={s.counts}>
              <span><Shield size={15}/> Parries <b>{fight.parries??0}</b></span>
              <span>Dodges <b>{fight.dodges??0}</b></span>
            </div>
            <p>{fight.status==='lost'?'Dodge Crush to avoid its effect. Parry to unlock double damage.':'Best for this gate · '+(fight.wave==null?data.soloRecords:data.records)[tier]+' turns'}</p>
          </div>
          <button className={s.primary} onClick={()=>setSummary(false)}>Choose gate <ChevronRight size={18}/></button>
        </div>:<div className={s.body}>
          <div className={s.scouting} aria-label="Enemy lineup">
            {lineup.map((e,i)=>{
              const stats=data.scouting?.[tier*3+i];
              return <div key={e.name}>
                <img src={e.art} alt=""/>
                <b>{e.role}</b>
                {stats && <><span>{stats[0]} HP</span><small data-fast={stats[2]>1} data-advantage={stats[4]>1}>{stats[1]} SPD · {stats[3]} AGI<br/>{stats[4]>1?'You ×'+stats[4]:stats[2]>1?'Foe ×'+stats[2]:'1 hit each'}</small></>}
              </div>;
            })}
          </div>
          <p className={s.trait}>{locked?'Reach Rank '+gates[pick-1].rank+' to challenge this gate.':higher?
            'One rank above you · +35% enemy HP and +20% damage':traits[tier]}</p>
          <div className={s.ranks} aria-label="Select gate">
            {gates.map((g,i)=><button key={g.rank} aria-label={'Rank '+g.rank+' gate'} aria-pressed={pick===i}
              data-cleared={!!data.records[i]} onClick={()=>setPick(i)}>{g.rank==='Monarch'?<Crown size={15}/>:g.rank}
              {i>highest+1?<Lock size={10}/>:i>highest?'↑':data.records[i]?<Trophy size={10}/>:null}</button>)}
          </div>
          <button className={s.primary} disabled={busy||!!error||locked} onClick={()=>void send('start')}>
            {locked?'Reach Rank '+gates[pick-1].rank:busy?'Entering…':data.keys?'Enter gate · 30 Gold on victory':'Practice · No reward'} <ChevronRight size={18}/>
          </button>
          <p>Rank {data.rank} · {data.speed} SPD / {data.agility} AGI with gear and skills. Both cap at 300. Only boss wins spend keys. Get one daily{legacyTrainingEnabled && ' and one for a rewarded workout'}.</p>
          {!locked && !!singleHitSpeed && data.speed<singleHitSpeed &&
            <Link className={s.speedTest} to="/recalibration?test=speed">
              <span>Stop enemy combos at {singleHitSpeed} SPD</span>Test Speed <ChevronRight size={15}/>
            </Link>}
          {data.skills && showSkills?
            <Link to="/skills">{skillBonuses?'Skills · '+skillBonuses:'Equip skills for dungeon bonuses'} <ChevronRight size={15}/></Link>:
            skillBonuses && <p>Skills · {skillBonuses}</p>}
          <CombatBonuses stats={data.gear}/>
          {data.provisional && <Link to="/recalibration">Starter stats · Take the Hunter Assessment</Link>}
          {data.boost && !!data.remaining && <p>{boons[data.boost]} · {data.remaining} entries left</p>}
          <div className={s.row}>{(legacyTrainingEnabled || data.trained) && <small>{data.trained?'Workout key earned':'Workout key available'}</small>}
            <Link to="/profile/gear"><Backpack size={16}/>Equipment</Link></div>
        </div>}
      </section>}
      {leaving && <Popup title="Leave this battle?" onClose={()=>setLeaving(false)}
        footer={<button className={s.primary} onClick={()=>void send('leave')}>Retreat</button>}>
        <p>Retreat to keep your key and end this fight. The timer keeps running while this prompt is open.</p>
      </Popup>}
      {help && <Popup title="Battle guide" eyebrow="Dungeon Gates" onClose={()=>setHelp(false)}>
        <div className={s.guide}>
          <p><b>{room.boss}.</b> {traits[tier]}</p>
          <p><b>Clear three waves.</b> Fight the scout, elite and boss. HP and companion cooldowns carry over. There’s no healing between waves. Only the boss pays Gold. Keys reset at midnight UTC+8.</p>
          <p><b><TokenIcon size={16}/> Weekly Token.</b> Use a key to beat a boss at your rank or higher in a Rank D or higher gate.</p>
          <p><b>Speed.</b> Higher gates have faster enemies. The scout is slowest and the boss is fastest. At 2× your opponent’s Speed you attack twice, at 3× you attack three times, and so on. The same goes for enemies. Zero Speed counts as one for this comparison. Time each strike separately. A timeout forfeits your remaining strikes.</p>
          <p><b>Higher ranks.</b> Challenge one rank above yours for 35% more enemy health and 20% more damage. Only fitness exams grant ranks.</p>
          <p><b>Attack.</b> Gold deals full damage, blue deals half rounded up, and outside misses. Let the countdown expire and the enemy attacks. The timer keeps running when you leave.</p>
          <p><b>Timing.</b> The faster the enemy is relative to you, the faster both markers move. Shadow boxing sets Agility. Endurance reduces incoming damage by up to 45%. Higher Agility than the enemy widens both zones. Lower Agility narrows them. Timing uses server arrival, so connection changes can affect it.</p>
          <p><b>Read the boss.</b> You hit first. Defend each incoming hit. The blade switches sides after each pass. Watch for false starts and sudden reversals on either side. Crush has a longer windup.</p>
          <p><b>Defend.</b> Blue dodges all damage. Gold parries and turns your next weapon attack into a Power attack. Land it on gold for double damage. One parry anywhere in a chain is enough. The bonus expires after your next action and never stacks. Missing or waiting too long takes the hit.</p>
          <p><b>Enrage.</b> The boss gets stronger at half health. Rank C and higher bosses summon a shade that absorbs 12 damage first.</p>
          <p><b>Warden set.</b> Equip the helmet, armor and sword together. A gold Power attack shields you from the next enemy combo.</p>
          <p><b>Companion.</b> Your companion assists automatically on a successful hit, then rests for three attacks. Shields protect against every hit in the next enemy chain. Higher evolution adds damage. {companion??'Choose a companion in Equipment before entering.'}</p>
          <p><b>Training.</b> Base attack starts at 15 and rises by 1 per 10 Strength up to 45. Stamina adds 1 HP per 2 points. The Katana adds 3 weapon damage and the Greatsword adds 6. Your stats and gear are fixed at entry.</p>
          {active && <><p>{fight.boost && boons[fight.boost]+' · '}Attack {fight.attack} · Agility {fight.agility}</p><CombatBonuses stats={fight.gear}/></>}
          {active && fight.skills && describePerks(fight.skills) && <p>Skills at entry · {describePerks(fight.skills)}</p>}
          <p>Read the rules before entering or between waves. Dungeon wins never grant rank, raid credit or competitive points.</p>
        </div>
      </Popup>}
    </div>
  </main>;
}
