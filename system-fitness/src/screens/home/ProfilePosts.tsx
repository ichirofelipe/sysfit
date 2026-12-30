import { useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { PostList } from './PostList';
import { usePostPage } from './usePostPage';
import { PostComposer } from './PostComposer';
import styles from './HomeScreen.module.css';

export function ProfilePosts({authorId}:{authorId?:string}) {
  // Only the signed-in hunter's profile omits the author.
  const scope = useMemo(()=>authorId===undefined?'mine':{authorId},[authorId]);
  const feed = usePostPage(scope);
  const [open,setOpen] = useState(false);
  const write = scope==='mine' ? ()=>setOpen(true) : undefined;
  return <section aria-label={write?'My posts':'Public posts'} className={styles.screen}>
    <div className={styles.feedHeader}>
      <h2>{write?'My posts':'Public posts'}</h2>
      <button className={styles.refresh} type="button" aria-label="Refresh posts" disabled={feed.status==='loading'} onClick={feed.refresh}>
        <RefreshCw size={17}/>
      </button>
      {write && <button type="button" className={styles.postBtn} onClick={write}>
        <Plus size={18} aria-hidden/>Post
      </button>}
    </div>
    <PostList key={feed.key} feed={feed} onWrite={write}/>
    {write && <PostComposer open={open} close={()=>setOpen(false)} onPublished={feed.prepend}/>}
  </section>;
}
