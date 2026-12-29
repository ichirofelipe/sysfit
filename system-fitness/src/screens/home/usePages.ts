import {useCallback,useEffect,useState} from 'react';
import type {Cursor} from '../../services/supabaseFeed';

type Page<T>={items:T[];next?:Cursor;liked?:Record<string,boolean>};
type Status='loading'|'ready'|'more'|'error';
export function usePages<T extends {id:string}>(key:string,fetchPage:(cursor?:Cursor)=>Promise<Page<T>>) {
  const [items,setItems]=useState<T[]>([]);
  const [liked,setLiked]=useState<Record<string,boolean>>({});
  const [request,setRequest]=useState<{key:string;cursor?:Cursor;attempt:number}>({key,attempt:0});
  const [next,setNext]=useState<Cursor>();
  const [status,setStatus]=useState<Status>('loading');
  if(key!==request.key){
    setRequest({key,attempt:0});
    setItems([]);setNext(undefined);setLiked({});setStatus('loading');
  }
  useEffect(()=>{
    if(!request.key)return;
    let current=true;
    void fetchPage(request.cursor).then(page=>{
      if(!current)return;
      setItems(old=>{
        const ids=new Set(old.map(item=>item.id));
        return [...old,...page.items.filter(item=>!ids.has(item.id))];
      });
      setLiked(old=>({...page.liked,...old}));
      setNext(page.next);setStatus('ready');
    }).catch(()=>{if(current)setStatus('error');});
    return ()=>{current=false;};
  },[fetchPage,request]);
  const more=useCallback(()=>{
    if(status==='more'||status==='loading')return;
    setStatus(next?'more':'loading');
    setRequest(current=>({key,cursor:next,attempt:current.attempt+1}));
  },[status,next,key]);
  return {items,setItems,liked,setLiked,more,status,hasMore:!!next};
}
