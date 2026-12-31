import {useState, type ReactNode} from 'react';
import {BookOpen} from 'lucide-react';
import {Popup} from '../../components/Popup/Popup';
import s from './Arena.module.css';

export function GuideButton({title,bodyClassName,children}:{
  title:string;bodyClassName?:string;children:ReactNode;
}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className={s.back} aria-label={title} title={title} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <BookOpen aria-hidden/><span>{title}</span>
    </button>
    {open && <Popup title={title} icon={<BookOpen size={22}/>} bodyClassName={bodyClassName} onClose={()=>setOpen(false)}>
      {children}
    </Popup>}
  </>;
}
