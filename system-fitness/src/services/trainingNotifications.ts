import {Capacitor} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';
import {useAuthStore} from '../stores/useAuthStore';

const base=51000;
const key='sysfit:training-reminder';
const ids=Array.from({length:7},(_,i)=>({id:base+i+1}));
export const nativeReminders=()=>Capacitor.getPlatform()==='android';

export function reminderPlan(days:number[],time:string){
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||days.some(d=>!Number.isInteger(d)||d<1||d>7))
    throw new Error('Choose a valid time and training days.');
  const [hour,minute]=time.split(':').map(Number);
  return [...new Set(days)].map(day=>({
    id:base+day,title:'SYSFIT · Training day',body:'Your scheduled session is ready. Open Training to review today’s plan.',
    schedule:{on:{weekday:day%7+1,hour,minute,second:0}},extra:{training:true},
  }));
}

export function savedTime(){
  if(!nativeReminders())return '';
  try{
    const value=JSON.parse(localStorage.getItem(key)??'null');
    return value && value.owner===useAuthStore.getState().currentUser?.id?String(value.time):'';
  }catch{return '';}
}

let changes=Promise.resolve();
export function scheduleTraining(days:number[],time:string){
  const owner=useAuthStore.getState().currentUser?.id;
  const run=changes.then(async()=>{
    if(!nativeReminders())return;
    const notifications=time?reminderPlan(days,time):[];
    if(time){
      if(!notifications.length || !owner)throw new Error('Choose training days first.');
      const {display}=await LocalNotifications.requestPermissions();
      if(display!=='granted')throw new Error('Allow SYSFIT notifications in Android settings, then retry.');
    }
    await LocalNotifications.cancel({notifications:ids});
    localStorage.removeItem(key);
    if(!time || owner!==useAuthStore.getState().currentUser?.id)return;
    try{
      await LocalNotifications.schedule({notifications});
      localStorage.setItem(key,JSON.stringify({owner,time}));
    }catch{
      await LocalNotifications.cancel({notifications:ids});
      throw new Error('Could not schedule reminders on this device.');
    }
  });
  changes=run.catch(()=>{});
  return run;
}

export function watchTrainingReminders(open:()=>void){
  if(!nativeReminders())return;
  const listener=LocalNotifications.addListener('localNotificationActionPerformed',event=>{
    if(event.notification.extra?.training && savedTime())open();
  });
  const stop=useAuthStore.subscribe((next,prev)=>{
    if(prev.currentUser && next.currentUser?.id!==prev.currentUser.id)
      void scheduleTraining([],'').catch(()=>{});
  });
  return ()=>{stop();void listener.then(handle=>handle.remove());};
}
