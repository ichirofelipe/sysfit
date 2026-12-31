import {Link,useSearchParams} from 'react-router-dom';
import {ArrowLeft,Camera,ChevronRight,MapPin,ScanLine} from 'lucide-react';
import {Hub} from '../../components/Hub/Hub';
import {assessmentCheck,checks,checkKeys,effectiveRating,freshness,useAssessment,type Assessment} from '../../services/hunterAssessment';
import {STARTER_RATING} from '../../lib/starterStats';
import {legacyTrainingEnabled} from '../../lib/legacyTraining';
import {experiments,type Experiment} from '../../lib/movementLab';
import {MovementLab} from './MovementLab';
import {artwork,units,labSeconds} from './measurementDisplay';
import {HunterAssessment} from './HunterAssessment';
import {GuideButton} from './GuideButton';
import {OutdoorTest} from './OutdoorTest';
import s from './Arena.module.css';
import a from './Assessment.module.css';

const labels=['Push-ups','Shadow boxing','Forearm plank','Squat cadence','Sustained squats'];
const poses={strength:'3',agility:'boxing',endurance:'5',speed:'1',run:'run',stamina:'0'};
const exercises=Object.keys(experiments) as Experiment[];
const modes=[['official','Official',ScanLine],['practice','Practice',Camera],['outdoor','Outdoor',MapPin]] as const;
const base='/recalibration';

function RatingsGuide({data}:{data?:Assessment}){
  const run=data?.speedRun;
  const gate=data?.gate;
  return <GuideButton title="How ratings work" bodyClassName={a.ratingsGuide}>
    <section>
      <h3>Official tests</h3>
      <p>Each stat starts at {STARTER_RATING}. Your first official test replaces the starter rating for that stat. After that, your rating uses your last two results under the same rules.</p>
      <p>Lower scores and zeros count. Interrupted tests leave your rating unchanged. Tests reset daily at midnight UTC+8.</p>
    </section>
    {data && (data.ratingCap || run || data.speedTarget) && <section>
      <h3>Full marks · {data.ratingCap??100} points</h3>
      <dl>
        {data.ratingCap && <>
          <dt>Strength</dt><dd>45 push-ups in 45s</dd>
          <dt>Stamina</dt><dd>50 squats in 60s</dd>
          <dt>Endurance</dt><dd>55s plank in 60s</dd>
        </>}
        {data.agilityTarget && <><dt>Agility</dt><dd>{data.agilityTarget} correct moves</dd></>}
        {run?<><dt>Speed</dt><dd>{run.meters} m in {run.seconds}s</dd></>:
          data.speedTarget && <><dt>Speed</dt><dd>{data.speedTarget} squats in {data.speedSeconds??30}s</dd></>}
      </dl>
      {run && <p>Camera squats earn up to {run.squatCap} Speed points. Running and squats share one daily attempt but have separate averages.</p>}
      <p>Your first score under new rules replaces your previous rating for that stat.</p>
    </section>}
    <section>
      <h3>Rank eligibility</h3>
      <p>After 30 days, ratings show as outdated. Inactivity never lowers your score.</p>
      <p>Rank exams require all five ratings from the last 60 days. After your first 60 days, this also applies to ranked duels and championships.</p>
      {gate && <p><b>Rank {gate.target} minimums</b><br/>{checkKeys.map((k,i)=>checks[i].name+' '+gate.requirements[k]).join(' · ')}</p>}
    </section>
  </GuideButton>;
}

export function AssessmentPage(){
  const [params]=useSearchParams();
  const lab=exercises.find(k=>k===params.get('lab'));
  const idx=checkKeys.findIndex(k=>k===params.get('test'));
  const mode=params.get('mode');
  if(idx>=0 || mode==='legacy')return <HunterAssessment key={idx+'-'+mode+'-'+params.get('method')} selected={idx>=0?idx:undefined} practice={mode==='practice'}/>;
  if(lab)return <Hub><div className={a.page}>
    <Link to={base+'?mode=practice'} className={s.back}><ArrowLeft/>All practice tests</Link>
    <MovementLab key={lab} timedExercise={lab}/>
  </div></Hub>;
  return <Picker mode={mode==='practice'||mode==='outdoor'?mode:'official'} profile={params.get('from')==='profile'} minute={params.get('duration')==='60'}/>;
}
function Picker({mode,profile,minute}:{mode:string;profile:boolean;minute:boolean}){
  const {data,error,request}=useAssessment();
  const now=Date.parse(data?.serverTime??'');
  const practice=mode==='practice';
  const records=data?.records;
  const total=Object.keys(records??{}).length;
  const gate=data?.gate;
  const legacy=data && !records;
  return <Hub><div className={a.page}>
    <div className={s.head+' '+a.heading}><h1>Assessment</h1>
      <div className={s.shortcuts}>
        {mode==='official' && <RatingsGuide data={data}/>}
        <Link className={s.back} to={profile?'/profile':'/profile?tab=record'}>{profile?'Profile':'Hunter record'}<ChevronRight/></Link>
      </div>
    </div>
    <div className={a.tabs}>{modes.map(([value,label,Icon])=>
      <Link key={value} aria-current={mode===value?'page':undefined} to={base+'?mode='+value}><Icon size={16}/>{label}</Link>)}</div>
    {mode==='outdoor'?<>
      {data?.speedRun && <Link className={s.secondary} to={base+'?test=speed'}>Official Speed · 60s run<ChevronRight/></Link>}
      <OutdoorTest key={String(minute)} minute={minute}/>
    </>:<>
      {practice?<p className={a.tip}>Unlimited timed tests. Practice never changes your ratings or uses an official attempt.</p>:<>
        {error && <button className={s.secondary} onClick={()=>void request().catch(()=>{})}>{error} · Retry</button>}
        {!data && !error && <p role="status">Checking your ratings…</p>}
        {legacy && <section className={s.card}><p>{data.stage?'Finish your existing assessment before switching to individual tests.':'Individual ratings need the phase 75 database update. Practice and outdoor tests are available.'}</p>
          <Link className={s.secondary} to={base+'?mode=legacy'}>Open five-check assessment</Link></section>}
        {records && <section className={a.overview}>
          <div className={s.head}><span className={s.label}>Current ratings</span><small>{total}/5 measured{data.ratingCap && ' · Max '+data.ratingCap}</small></div>
          <div className={a.scores}>{checkKeys.map((key,i)=>{
            const r=records[key];
            const rating=effectiveRating(data,key);
            return <Link key={key} to={base+'?test='+key} aria-label={checks[i].name+' '+rating+(r?'':' starter')+(gate?' · minimum '+gate.requirements[key]:'')}>
              <b>{rating}</b>{['STR','AGI','END','SPD','STA'][i]}
              {gate && <span className={a.minimum} data-met={!!r && rating>=gate.requirements[key]}>Min {gate.requirements[key]}</span>}
              {!r && <span className={a.starter}>Starter</span>}
            </Link>;
          })}</div>
          <small>{total<5?'Each test replaces one starter stat. Your rating can rise or fall.':'Your last two results under the same rules set each rating. It can rise or fall.'}</small>
          {total===0 && <Link className={s.back} to="/arena/dungeon">Play Dungeon Gates with starter stats<ChevronRight/></Link>}
          {data.competitive===false && <strong>Refresh all unmeasured or expired ratings to enter ranked duels and championships.</strong>}
          {gate && <Link className={s.back} to="/arena?mode=rank">{gate.qualified?'Ready for Rank '+gate.target:'Rank '+gate.target+' minimums · View exams'}<ChevronRight/></Link>}
        </section>}
        {records && data.stage && <Link to={base+'?test='+checkKeys[data.stage.index-1]} className={s.secondary}>Review interrupted {checks[data.stage.index-1].name} test</Link>}
      </>}
      {(practice || records) && <>
        <div className={s.head}><h2>{practice?'Camera practice':'Choose a test'}</h2>
          <span className={s.label}>{practice?'Private':'One per test daily'}</span></div>
        <div className={a.tests}>
          {checks.map((check,i)=>{
            const key=checkKeys[i],r=records?.[key];
            const state=freshness(r,now);
            const run=i===3 && !practice && data?.speedRun;
            const pose=run?'run':key;
            const previous=r?.legacy || (i===3 && (r?.recent[0].rules===1 || (run && r?.recent[0].rules===2)));
            const bestUnit=i===3 && r?.recent[0].rules===4?'m':units[i];
            return <Link className={a.test} data-pose={pose} key={key} to={base+'?test='+key+(practice?'&mode=practice':'')}>
              <img src={'/arena/pose-'+poses[pose]+'.webp'} alt=""/>
              <span>{check.name} · {i===1?'3 misses':(run?run.seconds:assessmentCheck(i,data,practice).seconds)+'s'}</span>
              <b>{run?'Outdoor run':labels[i]}</b>
              <small data-alert={state==='Expired'||state==='Outdated'}>{practice?'Start practice':r?
                (now<Date.parse(r.next)?'Done today':state)+(previous?' · Previous rating':' · Best '+r.best+' '+bestUnit):run?'GPS or squats':'Set your baseline'}</small>
            </Link>;
          })}
          {practice && exercises.map(k=><Link key={k} className={a.lab} to={base+'?lab='+k}>
            <img src={artwork(k)} alt=""/><span>Lab · {labSeconds(k)}s</span>
            <b>{experiments[k][0]}</b><small>{experiments[k][1]}</small>
          </Link>)}
        </div>
      </>}
      {!practice && (legacyTrainingEnabled?<Link className={s.back} to="/missions">Previous training &amp; activity<ChevronRight/></Link>:
        <Link className={s.back} to="/fatigue/injury">Movement restrictions<ChevronRight/></Link>)}
    </>}
  </div></Hub>;
}
