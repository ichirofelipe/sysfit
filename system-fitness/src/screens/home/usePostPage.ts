import { useCallback, useEffect, useState } from 'react';
import type { PersistedFeedPost } from '../../services/sessionPersistence';
import { readSupabaseFeedPosts, type Cursor, type FeedScope } from '../../services/supabaseFeed';
import { useAuthStore } from '../../stores/useAuthStore';
import { usePages } from './usePages';

export function usePostPage(scope:FeedScope|'events') {
  const currentUser = useAuthStore(state=>state.currentUser);
  const userId = currentUser?.id ?? 'guest';
  const [version,setVersion] = useState(0);
  const refresh = useCallback(()=>setVersion(v=>v+1),[]);
  useEffect(()=>{
    window.addEventListener('sysfit:blocks',refresh);
    return ()=>window.removeEventListener('sysfit:blocks',refresh);
  },[refresh]);
  const filter = typeof scope==='object' ? 'author:'+scope.authorId : scope;
  const key = scope==='events' ? '' : userId+':'+filter+':'+version;
  const fetchPosts = useCallback((cursor?:Cursor)=>
    readSupabaseFeedPosts(userId,scope==='events'?'all':scope,cursor),[userId,scope]);
  const posts = usePages<PersistedFeedPost>(key,fetchPosts);
  function prepend(post:PersistedFeedPost) {
    posts.setItems(prev=>[post,...prev.filter(p=>p.id!==post.id)]);
  }
  return {userId,currentUser,scope,key,posts,refresh,prepend,status:posts.status};
}
