import {Square} from 'lucide-react';
import {MOVES,type Move} from '../../lib/trials';
import {CameraStage,type CameraProps} from './CameraStage';
import s from './Arena.module.css';

type Props=Pick<CameraProps,'video'|'canvas'|'label'|'open'|'rate'> & {
  move:Move;phase:'align'|'starting'|'live'|'saving';progress:number;hint:string;
  score:number;goal?:number;unit?:string;left?:number;duration?:number;
  stop:()=>void;stopLabel:string;lost:boolean;countdown:number;
};

export function PoseSetup({move,phase,progress,hint,score,goal,unit,left,duration,stop,stopLabel,lost,countdown,...camera}:Props){
  const setup=phase==='align',live=phase==='live',saving=phase==='saving';
  const aligned=setup && countdown>0;
  const warning=setup?!aligned && !hint.startsWith('Opening'):live && lost;
  const cue=saving?'Verifying your movement…':hint;
  const status=saving?'Saving':phase==='starting'?'Starting':warning?'Adjust':aligned?'Aligned':live?'Live':'Setup';
  const detail=aligned?'Hold your position.':
    move==='push'?'Front or side view. Tucked elbows are OK. Keep your hands in view.':
    move==='squat'?'Front or side view. Stand tall with feet in frame.':'Front or side view. Show both forearms and legs.';
  return <CameraStage {...camera} name={MOVES[move].name} status={status} hint={cue}
    countdown={setup?countdown:undefined}
    tone={warning?'warning':aligned||live?'tracking':'waiting'}
    image={setup?'/arena/pose-'+({squat:0,push:3,plank:5}[move])+'.webp':undefined}
    detail={setup?detail:undefined}
    progress={setup?{label:'Starting pose progress',percent:progress}:
      live && left!=null && duration?{label:'Time elapsed',percent:100*(1-left/duration)}:undefined}
    metric={live?{value:score,unit:unit??MOVES[move].unit,goal}:undefined}
    clock={live && left!=null?{label:'Remaining',seconds:left}:undefined}
    onCancel={setup?stop:undefined}>
    {!saving && <button className={s.secondary} disabled={phase==='starting'} onClick={stop}>
      <Square fill="currentColor" aria-hidden/>{stopLabel}
    </button>}
  </CameraStage>;
}
