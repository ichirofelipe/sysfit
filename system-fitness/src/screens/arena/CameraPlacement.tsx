import {useState} from 'react';
import {ArrowLeftRight,ChevronDown,Frame,RotateCcw,ScanLine,Smartphone} from 'lucide-react';
import type {Move} from '../../lib/trials';
import type {Experiment} from '../../lib/movementLab';
import c from './CameraPlacement.module.css';
import {selectSide,isSide} from './cameraOrientation';
import {PlacementArt} from './PlacementArt';

type Exercise=Move|Experiment;
const tips:Record<Exercise,string>={
  push:'Face the phone. Leave room for both elbows as you lower your chest.',
  plank:'Point your hands toward the phone. If your torso hides your legs, shift the phone slightly to one side.',
  squat:'Face the phone. Keep your shoulders and both feet in view through the entire squat.',
  jacks:'Face the phone. Check that your raised hands and wide steps fit in the frame.',
  knees:'Face the phone. Keep your shoulders, hips and both feet visible as you lift each knee.',
  lunges:'Turn sideways. Leave room behind you for a full step back.',
  climbers:'Place the phone beside your mat. Keep your wrists, hips and feet in view as your knees move.',
  wall:'Turn sideways. Keep your feet and shoulders visible as you slide down the wall.',
  jumps:'Leave space above your head for the jump. Keep the floor under both feet in view.',
  calves:'Turn sideways. Include the floor below both heels and toes.',
  burpees:'Turn sideways. Leave room behind your feet for the plank and above you for the return.',
};

export function CameraPlacement({move}:{move:Exercise}){
  const [selected,choose]=useState(()=>({move,side:isSide(move)}));
  const side=selected.move===move?selected.side:isSide(move);
  const setSide=(value:boolean)=>{selectSide(move,value);choose({move,side:value});};
  const selectable=move==='push'||move==='plank'||move==='squat'||move==='jumps';
  const front=selectable?!side:move==='knees'||move==='jacks';
  const floor=move==='push'||move==='plank'||move==='climbers';
  const close=front && floor;
  const wide=floor && !front;
  const space=['jumps','burpees','jacks','lunges'].includes(move);
  const distance=close?'0.8–1.2':floor?'1.5–2':space?'2–3':'1.5–2.5';
  const angle=close?8:floor?5:20;
  const tip=wide && move!=='climbers'?'Turn the phone sideways beside your mat. Keep your shoulders, hips, knees and feet in view.':
    side && move==='squat'?'Turn sideways. Keep your nearest shoulder, hip, knee and ankle visible through the full squat.':tips[move];
  const title=move==='push'?'Push-up':move==='plank'?'Plank':move==='jumps'?'Squat jump':'Squat';
  const label=(front?'Front':'Side')+' view. Phone on the floor, tilted up about '+angle+' degrees. Try '+distance+' m'+(close?' from your hands.':' from your body.');
  return <section className={c.panel} aria-label="Phone placement">
    <div className={c.head}>
      <span><ScanLine size={18} aria-hidden/>Phone placement</span>
      {selectable?<div role="group" aria-label={title+' camera angle'}>
        <button type="button" aria-pressed={front} onClick={()=>setSide(false)}>Front</button>
        <button type="button" aria-pressed={!front} onClick={()=>setSide(true)}>Side</button>
      </div>:<b>{front?'Front view':'Side view'}</b>}
    </div>
    <div className={c.scene}>
      <PlacementArt front={front} floor={floor} low={move==='plank'} angle={angle} label={label}/>
      {wide && <span>Overhead</span>}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <dl className={c.metrics}>
        <div><dt><ArrowLeftRight/>{close?'From hands':'Distance'}</dt><dd>{distance} m</dd></div>
        <div><dt><RotateCcw/>Tilt up</dt><dd>~{angle}°</dd></div>
        <div><dt><Smartphone className={wide?c.wide:undefined}/>On floor</dt><dd>{wide?'Landscape':'Portrait'}</dd></div>
      </dl>
      <div className={c.tip}><Frame size={17} aria-hidden/><span>{tip}</span></div>
    </div>
    {move==='push' && <details className={c.grip}>
      <summary>Push-up variations<ChevronDown size={17}/></summary>
      <div>Keep your hands planted and knees off the floor. Lower your chest, then return to straight arms.</div>
      <svg className={c.arms} viewBox="0 0 320 88" role="img" aria-label="Top view of three push-up positions with tucked, standard and wider elbows">
        {['Tucked','Standard','Wide'].map((style,i)=><g key={style} transform={'translate('+(54+106*i)+' 0)'}>
          <path d="M-16 24Q0 15 16 24L11 57H-11Z" fill="#2966ac"/>
          <circle cy="14" r="9" fill="#b2e8ff"/>
          {[-1,1].map(sign=><g key={sign} transform={'scale('+sign+' 1)'}>
            <path d={'M14 26L'+(21+i*10)+' '+(49-i*9)+'L'+(8+i*13)+' 19'} stroke="#aadeff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
            <circle cx={8+i*13} cy="19" r="4" fill="#57f8cc"/>
            <circle cx={21+i*10} cy={49-i*9} r="3" fill="#44bdff"/>
          </g>)}
          <text textAnchor="middle" y="79" fill="#c5e6ff" fontSize="13" fontWeight="700">{style}</text>
        </g>)}
      </svg>
    </details>}
  </section>;
}
