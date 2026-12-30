import {useEffect,useState} from 'react';
import {MapPin,Navigation} from 'lucide-react';
import {distanceTracker,formatTime,runTests} from '../../lib/distanceTest';
import {readActiveRestrictions,getSafeSubstituteForRestrictions} from '../../services/sessionPersistence';
import {useAuthStore} from '../../stores/useAuthStore';
import s from './Arena.module.css';
import a from './Assessment.module.css';

export function OutdoorTest({minute=false}:{minute?:boolean}={}){
  const [index,select]=useState(minute?runTests.length-1:0);
  const goal=runTests[index];
  const timed='seconds' in goal;
  const [running,start]=useState(false);
  const [message,tell]=useState('');
  const [meters,show]=useState(0),[elapsed,tick]=useState(0);
  const owner=useAuthStore(s=>s.currentUser?.id);
  const key='sysfit.distance.v1.'+owner+'.'+index;
  const restricted=getSafeSubstituteForRestrictions(index===6?'Walk':'Run',readActiveRestrictions()).restricted;
  let best=0;
  try{best=Number(localStorage.getItem(key))||0;}catch{/* Private storage may be unavailable. */}
  useEffect(()=>{
    if(!running || restricted || !owner)return;
    const gps=navigator.geolocation,read=distanceTracker();
    let closed=false,watch:number|undefined;
    let origin:number|undefined,last=performance.now(),total=0;
    function close(){
      closed=true;
      if(watch!=null){gps.clearWatch(watch);watch=undefined;}
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange',hide);
    }
    function end(reason:string){
      close();start(false);tell(reason);
    }
    function hide(){if(document.hidden)end('Test interrupted. Keep SYSFIT visible. No result saved.');}
    function update(){
      if(closed)return;
      const now=performance.now();
      if(now-last>(origin==null?45000:12000)){
        end('GPS signal lost. Try again in an open area. No result saved.');return;
      }
      if(origin==null)return;
      const seconds=(now-origin)/1000;
      tick(seconds);
      if(timed?seconds>=goal.seconds:total>=goal.meters){
        if(now-last>5000){end('No recent GPS signal at the finish. Try again.');return;}
        if(timed)tick(goal.seconds);
        const value=timed?Math.round(total):Math.ceil(seconds);
        if(!timed)tick(value);
        let result='Complete · Private result';
        try{
          const prior=Number(localStorage.getItem(key));
          if(value>0 && (!prior || (timed?value>prior:value<prior))){
            localStorage.setItem(key,String(value));result='New personal best on this device';
          }
        }catch{result='Complete · Storage unavailable';}
        end(result);
      }
    }
    document.addEventListener('visibilitychange',hide);
    const clock=window.setInterval(update,250);
    try{
      if(!gps)throw Error();
      watch=gps.watchPosition(pos=>{
        if(closed)return;
        update();
        if(closed)return;
        const {latitude:lat,longitude:lon,accuracy}=pos.coords;
        const fix=read({lat,lon,accuracy,time:pos.timestamp},Date.now());
        if(fix.state==='waiting'){tell('Waiting for a clear GPS signal…');return;}
        if(fix.state!=='ok'){end('Unreliable GPS movement. No result saved.');return;}
        last=performance.now();
        origin??=last;
        total=fix.meters;show(Math.round(total));
        tell('Tracking · GPS accuracy ±'+Math.round(accuracy)+' m');update();
      },err=>{if(!closed)end(err.code===1?'Allow precise location to start.':'GPS unavailable. Try again outdoors.');},
      {enableHighAccuracy:true,maximumAge:0,timeout:30000});
      if(closed)gps.clearWatch(watch);
    }catch{end('GPS unavailable on this device.');}
    return close;
  },[running,restricted,owner,goal,timed,key]);
  return <section className={s.card}>
    <div className={s.head}><h2>Outdoor tests</h2><span className={s.tag}>Private GPS</span></div>
    <div className={a.filters}>{runTests.map((g,i)=><button key={g.label} disabled={running} aria-pressed={i===index}
      onClick={()=>{select(i);show(0);tick(0);tell('');}}>{g.label}</button>)}</div>
    <p>{timed?'Measure distance in '+goal.label+'.':'Measure time over '+goal.label+'.'} The timer starts on a clear signal. Keep the app open and screen on.</p>
    <div className={a.gps}><Navigation/><b>{meters} m</b><span>{formatTime(elapsed)}{timed?' / '+formatTime(goal.seconds):''}</span></div>
    {!!best && <small>Best on this phone · {timed?best+' m':formatTime(best)}</small>}
    {message && <p role="status">{message}</p>}
    {restricted?<p>Paused due to a movement restriction.</p>:running?
      <button className={s.secondary} onClick={()=>{start(false);tell('Stopped · No result saved');}}>Stop test</button>:
      <button className={s.action} disabled={!owner} onClick={()=>{show(0);tick(0);tell('Finding GPS signal…');start(true);}}><MapPin/>Start GPS test</button>}
    <small>Only your best distance or time is saved locally. Routes stay off your profile. GPS practice has no effect on stats or rankings.</small>
  </section>;
}
