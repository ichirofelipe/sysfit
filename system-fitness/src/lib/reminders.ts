const codes=['MO','TU','WE','TH','FR','SA','SU'];
const stamp=(date:Date)=>date.toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';

// Floating local times follow the device calendar when the player travels.
export function trainingCalendar(days:number[],time:string,now=new Date()){
  const selected=codes.filter((_,i)=>days.includes(i+1));
  if(!selected.length || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Pick days and time');
  const [hour,minute]=time.split(':').map(Number);
  const start=new Date(now);
  start.setHours(hour,minute,0,0);
  while(start<=now || !days.includes(start.getDay()||7))start.setDate(start.getDate()+1);
  const local=stamp(new Date(start.getTime()-start.getTimezoneOffset()*60000)).slice(0,-1);
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SYSFIT//Training//EN','BEGIN:VEVENT',
    'UID:training-'+local+'@sysfit.local','DTSTAMP:'+stamp(now),'DTSTART:'+local,'DURATION:PT15M',
    'RRULE:FREQ=WEEKLY;BYDAY='+selected.join(','),'SUMMARY:SYSFIT training',
    'DESCRIPTION:Open Training to review your plan.','BEGIN:VALARM','TRIGGER:-PT5M',
    'ACTION:DISPLAY','DESCRIPTION:SYSFIT training in 5 minutes','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
