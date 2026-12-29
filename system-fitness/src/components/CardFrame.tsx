import type { ReactNode } from 'react';
import { shopImage } from '../lib/premiumCatalog';
import s from './CardFrame.module.css';

/** Keep the frame behind the entire card, including its clipping boundary. */
export function CardFrame({frame,children}:{frame?:string;children:ReactNode}) {
  return <div className={s.mount} data-frame={frame}>
    {frame && <img className={s.rim} src={shopImage(frame)} alt="" />}
    {children}
  </div>;
}
