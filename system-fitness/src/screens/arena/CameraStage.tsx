import {useLayoutEffect,useRef,type ReactNode,type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {CircleCheck, Focus, ScanLine, TriangleAlert} from 'lucide-react';
import {cameraHeadline} from '../../lib/cameraCoach';
import type {CameraRate} from '../../lib/cameraSampling';
import c from './CameraStage.module.css';

export type CameraProps={
  video:RefObject<HTMLVideoElement|null>;
  canvas:RefObject<HTMLCanvasElement|null>;
  open?:boolean;
  label:string;
  name:string;
  status:string;
  tone:'waiting'|'tracking'|'warning';
  hint:string;
  countdown?:number;
  rate?:CameraRate;
  detail?:string;
  prompt?:ReactNode;
  image?:string;
  metric?:{value:number;unit:string;goal?:number};
  clock?:{label:string;seconds:number};
  progress?:{label:string;percent:number};
  children:ReactNode;
  onCancel?:()=>void;
};

// Keep one video/canvas pair mounted across setup, prompts, rests and live play.
// A modal keeps navigation and chat out of the camera and keyboard focus order.
export function CameraStage({video,canvas,open=true,label,name,status,tone,hint,countdown,detail,image,
  metric,clock,progress,children,onCancel,rate,prompt}:CameraProps){
  const ref=useRef<HTMLDialogElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    if(!open)return;
    dialog.showModal();
    heading.current?.focus({preventScroll:true});
    dialog.scrollTop=0;
    return ()=>{dialog.close();};
  },[open]);
  const Icon=tone==='warning'?TriangleAlert:tone==='waiting'?Focus:CircleCheck;
  const headline=cameraHeadline(hint,countdown);
  return createPortal(<dialog ref={ref} className={c.stage} aria-label={label+' · '+name}
    data-tone={tone} onCancel={e=>{e.preventDefault();onCancel?.();}}>
    <div className={c.layout}>
      <div className={c.heading}>
        <div><div className={c.label}><ScanLine size={16}/>{label}</div><h1 ref={heading} tabIndex={-1}>{name}</h1></div>
        <span className={c.state}><Icon size={16}/>{status}</span>
      </div>
      {rate && <div className={c.rate} data-low={rate.samples<4} aria-label="Detection speed and tracking">
        {rate.device && rate.device+' · '}{rate.detector} FPS · {rate.tracked}% tracked
        {rate.latencyMs!=null && ' · '+rate.latencyMs+' ms'}
      </div>}
      <div className={c.view}>
        <video muted playsInline ref={video} aria-label="Mirrored camera preview"/>
        <canvas ref={canvas} aria-hidden/>
      </div>
      {prompt}
      {!prompt && headline && <div aria-hidden="true" className={c.signal} data-long={headline.length>10}>
        <span>{headline}</span>
      </div>}
      {metric?.unit==='reps' && metric.value>0 && <div key={metric.value} className={c.credit} aria-hidden="true">
        <CircleCheck/> {metric.value}
      </div>}
      <div className={c.coach}>
        {(metric || clock) && <div className={c.stats}>
          {metric && <div><span>{metric.unit}</span>
            <b>{metric.value}{!!metric.goal && <small> / {metric.goal}</small>}</b>
          </div>}
          {clock && <div data-urgent={clock.label!=='Survived' && clock.seconds<=5} role="timer" aria-label={clock.label+' · '+clock.seconds+'s'}>
            <span>{clock.label}</span>
            <b>{Math.floor(clock.seconds/60)}:{String(clock.seconds%60).padStart(2,'0')}</b>
          </div>}
        </div>}
        <div className={c.guide}>
          {image && <img src={image} alt="Starting position"/>}
          <div>
            <div className={c.cue} role="status" aria-atomic="true">
              {countdown?<div className={c.countdown}>Starting in <b>{countdown}</b></div>:hint}
            </div>
            {detail && <div className={c.detail}>{detail}</div>}
          </div>
        </div>
        {progress && <progress className={c.meter} max={100} value={progress.percent} aria-label={progress.label}/>}
      </div>
      <div className={c.controls}>{children}</div>
    </div>
  </dialog>,document.body);
}
