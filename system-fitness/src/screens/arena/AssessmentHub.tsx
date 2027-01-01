import {Link,useSearchParams} from 'react-router-dom';
import {ArrowLeft,Camera,ChevronRight,MapPin,ScanLine} from 'lucide-react';
import {Hub} from '../../components/Hub/Hub';
import {assessmentCheck,checks,checkKeys,freshness,useAssessment,type Assessment,type Attribute} from '../../services/hunterAssessment';
import {statDisplay} from '../../components/statDisplay';
import {STARTER_RATING} from '../../lib/starterStats';
import {legacyTrainingEnabled} from '../../lib/legacyTraining';
import {experiments,type Experiment} from '../../lib/movementLab';
import {MovementLab} from './MovementLab';
import {artwork,units,labSeconds} from './measurementDisplay';
import {HunterAssessment} from './HunterAssessment';
import {GuideButton} from './GuideButton';
import {RatingsOverview} from './RatingsOverview';
import {OutdoorTest} from './OutdoorTest';
import s from './Arena.module.css';
import a from './Assessment.module.css';

const labels=['Push-ups','Shadow boxing','Forearm plank','Squat cadence','Sustained squats'];
const poses={strength:'3',agility:'boxing',endurance:'5',speed:'1',run:'run',stamina:'0'};
const exercises=Object.keys(experiments) as Experiment[];
const modes=[['official','Official',ScanLine],['practice','Practice',Camera],['outdoor','Outdoor',MapPin]] as const;
const base='/recalibration';

function StatName({stat}:{stat:Attribute}){
  const {Icon,color,label}=statDisplay[stat];
  return <dt><Icon size={16} color={color} aria-hidden/>{label}</dt>;
}

function RatingsGuide({data}:{data?:Assessment}){
  const run=data?.speedRun;
  const gate=data?.gate;
  return <GuideButton title="How stats work" bodyClassName={a.ratingsGuide}>
    <section>
      <h3>Official tests</h3>
      <p>Each stat starts at {data?.baseStats?.strength??STARTER_RATING}. Your first official test replaces the starting value. After that, your stat uses your last two results under the same rules.</p>
      <p>Lower scores and zeros count. Interrupted tests leave your stats unchanged. Tests reset daily at midnight UTC+8.</p>
    </section>
    {data && (data.ratingCap || run || data.speedTarget) && <section>
      <h3>Full marks · {data.ratingCap??100} points</h3>
      <dl>
        {data.ratingCap && <><StatName stat="strength"/><dd>45 push-ups in 45s</dd></>}
        {data.agilityTarget && <><StatName stat="agility"/><dd>{data.agilityTarget} correct moves</dd></>}
        {data.ratingCap && <><StatName stat="endurance"/><dd>55s plank in 60s</dd></>}
        {run?<><StatName stat="speed"/><dd>{run.meters} m in {run.seconds}s</dd></>:
          data.speedTarget && <><StatName stat="speed"/><dd>{data.speedTarget} squats in {data.speedSeconds??30}s</dd></>}
        {data.ratingCap && <><StatName stat="stamina"/><dd>50 squats in 60s</dd></>}
      </dl>
      {run && <p>Camera squats earn up to {run.squatCap} Speed points. Running and squats share one daily attempt but have separate averages.</p>}
      <p>Your first score under new rules replaces the previous value for that stat.</p>
    </section>}
    <section>
      <h3>Rank eligibility</h3>
      {gate && <p>The blue shape shows your stats. The dashed outline marks the next rank’s minimums. Tap a bar to open its test.</p>}
      <p>After 30 days, stats show as outdated. Inactivity never lowers your score.</p>
      <p>Rank exams require all five stats from the last 60 days. After your first 60 days, this also applies to ranked duels and championships.</p>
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
  const legacy=data && !records;
  return <Hub><div className={a.page}>
    <div className={s.head+' '+a.heading}><h1>Assessment</h1>
      <div className={s.shortcuts}>
        {mode==='official' && <RatingsGuide data={data}/>}
        {profile && <Link className={s.back} to="/profile">Profile<ChevronRight/></Link>}
      </div>
    </div>
    <div className={a.tabs}>{modes.map(([value,label,Icon])=>
      <Link key={value} aria-current={mode===value?'page':undefined} to={base+'?mode='+value}><Icon size={16}/>{label}</Link>)}</div>
    {mode==='outdoor'?<>
      {data?.speedRun && <Link className={s.secondary} to={base+'?test=speed'}>Official Speed · 60s run<ChevronRight/></Link>}
      <OutdoorTest key={String(minute)} minute={minute}/>
    </>:<>
      {practice?<p className={a.tip}>Unlimited timed tests. Practice never changes your stats or uses an official attempt.</p>:<>
        {error && <button className={s.secondary} onClick={()=>void request().catch(()=>{})}>{error} · Retry</button>}
        {!data && !error && <p role="status">Checking your stats…</p>}
        {legacy && <section className={s.card}><p>{data.stage?'Finish your existing assessment before switching to individual tests.':'Individual ratings need the phase 75 database update. Practice and outdoor tests are available.'}</p>
          <Link className={s.secondary} to={base+'?mode=legacy'}>Open five-check assessment</Link></section>}
        {records && <RatingsOverview data={data}/>}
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
