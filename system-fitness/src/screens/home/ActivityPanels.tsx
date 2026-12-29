import { useState, useCallback, useEffect } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Clock3 } from 'lucide-react';
import { calendarDays, shiftDay, loadDay, loadMonth, setLog, type ActivityDays, type ActivityMonth } from './activity';
import { usePages } from './usePages';
import type { Cursor } from '../../services/supabaseFeed';
import s from './Dashboard.module.css';

type ActivityProps = { days: ActivityDays; today: string };
const format = (key: string, options: Intl.DateTimeFormatOptions) =>
  new Date(key).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });

export function WeeklyChart({ days, today, onOpen }: ActivityProps & { onOpen: () => void }) {
  const [metric, setMetric] = useState<'XP' | 'Minutes'>(()=>{
    const week=Array.from({length:7},(_,i)=>days[shiftDay(today,i-6)]);
    return week.some(d=>d?.seconds) && !week.some(d=>d?.xp)?'Minutes':'XP';
  });
  const [selected, setSelected] = useState<number>();
  const points = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(today, i - 6);
    const totals=days[date];
    const amount=(metric==='XP'?totals?.xp:totals?.seconds)??0;
    return {date,count:totals?.sessions??0,amount,value:metric==='XP'?amount:Math.round(amount/60)};
  });
  const ceiling = Math.max(metric === 'XP' ? 100 : 20, Math.ceil(Math.max(...points.map(p => p.value)) / 20) * 20);
  const coords = points.map((point, i) => [6 + i * 48, 112 - point.value / ceiling * 105]);
  const path = coords.reduce((d,[x,y],i) => i === 0 ? `M${x} ${y}` :
    d + ` C${x-23} ${coords[i-1][1]} ${x-25} ${y} ${x} ${y}`, '');
  const sum = Math.round(points.reduce((n,p)=>n+p.amount,0)/(metric==='XP'?1:60));
  const active = selected ?? 6;
  return <section className={s.chart}>
    <div className={s.titleRow}>
      <h2>Weekly activity</h2>
      <div className={s.picker}>
        {(['XP','Minutes'] as const).map(key => <button key={key} aria-pressed={metric === key}
          onClick={() => setMetric(key)}>{key}</button>)}
      </div>
    </div>
    <div className={s.total} aria-live="polite">
      <strong>{selected === undefined ? sum : points[active].value} {metric === 'XP' ? 'XP' : 'min'}</strong>
      {selected === undefined ? 'Last 7 days' : format(points[active].date, { month:'short',day:'numeric' })}
    </div>
    <div className={s.plot}>
      <div className={s.scale}>{[1,.75,.5,.25,0].map(f => <span key={f}>{ceiling*f}</span>)}</div>
      <svg viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#289fff" stopOpacity=".42" /><stop offset="1" stopColor="#255cff" stopOpacity=".01"/>
          </linearGradient>
          <linearGradient id="curve" gradientUnits="userSpaceOnUse" x2="300"><stop stopColor="#388aff"/><stop offset="1" stopColor="#42f4ec"/></linearGradient>
        </defs>
        {[0,1,2,3,4].map(i => <path key={i} d={`M0 ${7+i*26.25}h300`} stroke="#253655" strokeDasharray="3 4"/>)}
        <path fill="url(#area)" d={path + ' V112 H6Z'} />
        <path fill="none" stroke="url(#curve)" strokeWidth="3" vectorEffect="non-scaling-stroke" d={path}/>
        {coords.map(([x,y],i) => <circle key={i} cx={x} cy={y} r={active === i ? 4.6 : 2.9} fill={active === i ? '#d6ffff' : '#122945'} stroke="#4edaff" strokeWidth="1.6"/>)}
      </svg>
      <div className={s.dates}>{points.map(({date, value},i) => <button key={date} aria-pressed={selected === i}
        aria-label={date + ', ' + value + ' ' + metric} onClick={() => setSelected(selected === i ? undefined : i)}>
        {format(date,{weekday:'short'})}
      </button>)}</div>
    </div>
    <button className={s.calendarLink} onClick={onOpen}>
      <CalendarDays size={17}/> {points.filter(p => p.count).length} of 7 days active
      <span>Calendar <ChevronRight size={15}/></span>
    </button>
  </section>;
}

function useMonth(month:string){
  const [result,setResult]=useState<{month:string;data?:ActivityMonth}>();
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!month)return;
    let current=true;
    void loadMonth(month).then(data=>{if(current)setResult({month,data});},()=>{if(current)setResult({month});});
    return ()=>{current=false;};
  },[month,attempt]);
  return {data:result?.month===month?result.data:undefined,
    status:result?.month===month?<button onClick={()=>{setResult(undefined);setAttempt(n=>n+1);}}>Couldn’t load workouts. Retry</button>:<p role="status">Loading workouts…</p>};
}

export function Activity({today}:{today:string}){
  const {data,status}=useMonth(today.slice(0,7));
  if(!data)return status;
  return <><WeeklyChart days={data.days} today={today} onOpen={()=>document.getElementById('calendar')?.scrollIntoView()}/>
    <div id="calendar"><ActivityCalendar current={data} today={today}/></div></>;
}

function DayLog({day}:{day:string}){
  const fetchDay=useCallback((cursor?:Cursor)=>loadDay(day,cursor),[day]);
  const page=usePages(day,fetchDay);
  return <>
    {page.items.map(run=>{
      const arena=!!run.arena_mode;
      const check=run.arena_mode==='benchmark';
      const completed=run.completed??(run.blocks_done===run.total_blocks);
      const duration=run.elapsed_seconds<60?run.elapsed_seconds+'s':Math.round(run.elapsed_seconds/60)+' min';
      return <details key={run.id} className={s.record}>
        <summary className={s.log}>
          {completed?<CircleCheck size={20}/>:<Clock3 size={20}/>}
          <div>{run.mission_title||'Training session'}
            <small>{run.blocks_done} / {run.total_blocks} {arena?'stages':'blocks'}{(!arena || run.elapsed_seconds>0) && ' · '+duration}</small>
            <small>{check?'Record saved':completed?(arena?'Cleared':'Completed'):'Partial'} · View {check?'result':arena?'stages':'sets'}</small>
          </div>
          <b>{check?'Check':arena?'Arena':'+'+run.awarded_xp+' XP'}</b>
        </summary>
        {run.blocks.length===0 && <p>No exercise details saved for this workout.</p>}
        {run.blocks.map((block,i)=><div key={i} className={s.setLog}>
          <strong>{block.name}</strong><small>{check?'Measured':'Target'} · {!arena && block.sets+' × '}{block.target}{/^\d+$/.test(block.target)?' reps':''}</small>
          <span data-done={block.done}>{arena && !block.amounts?.length?'No stage result':setLog(block)}</span>
        </div>)}
      </details>;
    })}
    {page.status==='error'?<button onClick={page.more}>Couldn’t load sessions. Retry</button>:
      page.status!=='ready'?<p role="status">Loading sessions…</p>:
      page.hasMore?<button onClick={page.more}>Older sessions</button>:!page.items.length && <p>No workouts recorded on this day.</p>}
  </>;
}

export function ActivityCalendar({current,today}:{current:ActivityMonth;today:string}) {
  const [day, setDay] = useState(today);
  const month = day.slice(0,7);
  const first = month + '-01';
  const cells = calendarDays(month);
  const isCurrent=month===today.slice(0,7);
  const {data,status}=useMonth(isCurrent?'':month);
  const days=isCurrent?current.days:data?.days;
  const prev = shiftDay(first, -1);
  const next = shiftDay(first, cells.length);
  const earliest = current.first ?? today;
  return <section className={s.calendar}>
    <div className={s.titleRow}>
      <button aria-label="Previous month" disabled={prev < earliest} onClick={() => setDay(prev)}><ChevronLeft /></button>
      <h2>{format(first,{month:'long', year:'numeric'})}</h2>
      <button aria-label="Next month" disabled={next > today} onClick={() => setDay(next)}><ChevronRight /></button>
    </div>
    {!days?status:<><div className={s.month}>
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => <span key={d}>{d}</span>)}
      {cells.map(({key,column},i) => <button key={key} style={{gridColumnStart:column}} aria-label={key + ', ' + (days[key]?.sessions ?? 0) + ' workouts'}
        data-trained={!!days[key]} data-partial={days[key]?.completed===0} aria-pressed={day === key} disabled={key > today} onClick={() => setDay(key)}>{i+1}</button>)}
    </div>
    <h3>{format(day,{weekday:'long',month:'long',day:'numeric'})}</h3>
    {days[day]?<DayLog day={day}/>:<p>No workouts recorded on this day.</p>}
    </>}
    <small>UTC+8 · Includes training, saved benchmarks and scored Arena attempts. Blue marks completed workouts. Amber marks partial effort only.</small>
  </section>;
}
