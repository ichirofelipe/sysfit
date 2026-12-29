import {useState} from 'react';
import {ScanLine} from 'lucide-react';
import type {Move} from '../../lib/trials';
import type {Experiment} from '../../lib/movementLab';
import c from './CameraPlacement.module.css';
import {selectSide,isSide} from './cameraOrientation';

type Exercise=Move|Experiment;
const tips:Record<Exercise,string>={
  push:'Use a narrow or wide grip. Elbows can stay tucked. Keep your hands planted and knees off the floor. Lower your chest, then return to straight arms.',
  plank:'Rest on your forearms with hands toward the phone. Keep hips and legs aligned. If your chest hides your legs, move the phone a little to one side.',
  squat:'Fit both feet and shoulders in view. Bend at the hips and knees, then stand tall between reps. Your hands can stay near your chest.',
  jacks:'Face the screen. Check that your raised hands and wide steps fit before starting.',
  knees:'Face the screen. Keep your shoulders, hips and both feet visible as you lift each knee.',
  lunges:'Turn sideways. Leave room behind you for a full step back.',
  climbers:'Place the phone beside your mat. Show both wrists, hips and feet in a high plank.',
  wall:'Face sideways. Keep your feet and shoulders visible as you slide down the wall.',
  jumps:'Face the screen or turn sideways. Leave room above your head and show the floor under both feet.',
  calves:'Stand sideways. Include the floor below both heels and toes.',
  burpees:'Turn sideways. Leave room behind your feet for the plank and above you for the return.',
};

export function CameraPlacement({move}:{move:Exercise}){
  const [selected,choose]=useState(()=>({move,side:isSide(move)}));
  const side=selected.move===move?selected.side:isSide(move);
  const setSide=(value:boolean)=>{selectSide(move,value);choose({move,side:value});};
  const selectable=move==='push'||move==='plank'||move==='squat';
  const front=selectable?!side:move==='knees'||move==='jacks'||move==='jumps';
  const floor=move==='push'||move==='plank'||move==='climbers';
  const close=front && floor;
  const space=['jumps','burpees','jacks','lunges'].includes(move);
  const distance=close?'0.8–1.2 m':floor?'1.5–2 m':space?'2–3 m':'1.5–2.5 m';
  const angle=close?8:floor?5:20;
  const tip=floor && side?'Turn your phone sideways beside the mat. Fit your shoulders, hips, knees and feet in view. Android opens the camera in landscape.':
    side && move==='squat'?'Stand sideways. Keep your nearest shoulder, hip, knee and ankle visible through the full squat.':tips[move];
  return <div className={c.panel}>
    <div className={c.head}><span><ScanLine size={16}/>Phone placement</span>
      {selectable?<div role="group" aria-label={(move==='push'?'Push-up':move==='plank'?'Plank':'Squat')+' camera angle'}>
        <button type="button" aria-pressed={front} onClick={()=>setSide(false)}>Front</button>
        <button type="button" aria-pressed={side} onClick={()=>setSide(true)}>Side</button>
      </div>:<b>{front?'Front view':'Side view'}</b>}
    </div>
    <svg viewBox="0 0 320 120" className={c.scene} role="img"
      aria-label={(front?'Front':'Side')+' view. Phone on the floor, tilted up about '+angle+' degrees. Try '+distance+(close?' from your hands.':' from your body.')}>
      {floor && !front?<g>
        <text x="10" y="16" fill="#8cddff" fontSize="11" fontWeight="700">TOP VIEW</text>
        <path d="M152 94L74 9H230Z" fill="#128ffb" opacity=".16"/>
        <path d="M152 94L74 9M152 94L230 9" fill="none" stroke="#439bde" strokeDasharray="3 4"/>
        <rect x="92" y="15" width="126" height="36" rx="5" stroke="#3576b0" fill="#102b48"/>
        <circle cx="106" cy="33" r="6" fill="#b2e8ff"/>
        <path d="M112 23Q118 19 128 23L151 27L162 25L172 33L162 41L151 39L128 43Q118 47 112 43Z" fill="#338bf5"/>
        <path d="M119 23L116 18H104M119 43L116 48H104M163 29L210 27M163 37L210 39" stroke="#b2e8ff" strokeWidth="5" strokeLinecap="round" fill="none"/>
        <rect x="127" y="94" width="50" height="11" rx="4" stroke="#b2e8ff" strokeWidth="2" fill="#102b48"/>
        <circle cx="152" cy="94" r="3" fill="#58e4d0"/>
        <path d="M145 57H159M152 57V86M145 86H159" stroke="#58e4d0"/>
        <text x="163" y="76" fill="#74f6dd" fontSize="13" fontWeight="700">{distance}</text>
        <text x="185" y="104" fill="#8cddff" fontSize="12" fontWeight="700">~{angle}° up</text>
      </g>:<>
      <path d="M14 94H306" stroke="#527195"/>
      <path d={floor?'M32 66L294 4V94H32Z':'M25 68L257 0V94H25Z'} fill="#128ffb" opacity=".13"/>
      <path d={floor?'M32 66L294 4M32 66L294 94':'M25 68L257 0M25 68L257 94'} stroke="#439bde" strokeDasharray="3 4"/>
      <g transform={'rotate(-'+angle+' 33 94)'}>
        <rect x="27" y="59" width="8" height="35" rx="3" fill="#0e2a4a" stroke="#a5e6ff" strokeWidth="1.6"/>
        <path d="M35 62V90" stroke="#3fd7ff" strokeWidth="2.5"/>
        <circle cx="35" cy="65" r="2.2" fill="white"/>
      </g>
      <path d="M32 60V94" stroke="#91b5de" strokeDasharray="2 3"/>
      <text x="14" y="48" fill="#8cddff" fontSize="12" fontWeight="700">~{angle}° up</text>
      <g fill="#b2e8ff" strokeLinecap="round" strokeLinejoin="round">
        {floor?<g transform={move==='plank'?'translate(-52 9) scale(1 .9)':'translate(-52 0)'}>
          <path d="M159 56Q153 49 159 44Q166 38 171 46L178 49L174 55L169 53L167 59L161 57Z"/>
          <path d="M172 48Q182 44 197 52L219 60L217 73L197 65Q174 65 172 48" fill="#338bf5"/>
          <path d="M216 59Q227 60 243 73L239 81L212 72Z" fill="#6eafff"/>
          <path d="M241 73L256 76L273 84L278 82L282 94H278L273 89L240 81Z"/>
          {move==='plank'?<path d="M174 53L171 89H148" fill="none" stroke="#b2e8ff" strokeWidth="8"/>:
            <path d="M174 53Q178 48 182 55L184 73L182 92H169L176 88L175 74Z"/>}
          <circle cx="173" cy="91" r="3" fill="#52ffdc"/>
        </g>:<g transform="translate(240 0)">
          <circle cx="0" cy="16" r="7"/>
          <path d="M-4 21V26H4V21Z"/>
          <path d="M-9 28L0 24L9 28L7 53H-7Z" fill="#338bf5"/>
          <path d={front?'M-8 29L-15 55M8 29L15 55M-4 53L-9 90H-13M4 53L9 90H13':
            'M-2 29L-5 43L-3 56M-2 53L-4 90H-10M3 53L6 90H1'} stroke="#b2e8ff" strokeWidth="6" fill="none"/>
          <path d="M-8 49H8L9 65H2L0 57L-2 65H-9Z" fill="#6eafff"/>
        </g>}
      </g>
      <g stroke="#58e4d0" strokeWidth="1.4" fill="none">
        <path d={'M33 102v9m0-4H'+(close?123:240)+'v-5v9'}/>
      </g>
      <text x={close?134:248} y="111" fill="#74f6dd" fontSize="13" fontWeight="700">{distance}</text>
      </>}
    </svg>
    <div className={c.tip}>{tip}</div>
    {move==='push' && <svg className={c.arms} viewBox="0 0 320 88" role="img" aria-label="Top view of three push-up positions with tucked, standard and wider elbows">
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
    </svg>}
    <small>Suggested starting distance{close?' from your hands':''}. Adjust until the preview fits.</small>
  </div>;
}
