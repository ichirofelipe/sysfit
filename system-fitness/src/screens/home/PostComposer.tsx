import { useState } from 'react';
import { Globe2, Send } from 'lucide-react';
import { Popup } from '../../components/Popup/Popup';
import { readProgression, type PersistedFeedPost } from '../../services/sessionPersistence';
import { appendSupabaseFeedPost } from '../../services/supabaseFeed';
import { useAuthStore } from '../../stores/useAuthStore';
import a from '../arena/Arena.module.css';
import styles from './HomeScreen.module.css';

type Props = {
  open: boolean;
  draft?: string;
  achievement?: string;
  close: () => void;
  onPublished: (post: PersistedFeedPost) => void;
};

export function PostComposer({open, draft, achievement: initialAchievement, close, onPublished}: Props) {
  const currentUser = useAuthStore((state) => state.currentUser);
  const userId = currentUser?.id ?? 'guest';
  const currentUserName = currentUser?.name?.trim() || 'Anonymous Hunter';
  const currentUserAvatarUrl = currentUser?.avatarUrl;
  const currentUserDisplayMode = currentUser?.displayMode;
  const [achievement,setAchievement] = useState(initialAchievement);
  const [composerText, setComposerText] = useState(draft ?? '');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState('');

  async function handleSubmitPost() {
    const trimmed = composerText.trim();
    if (!trimmed || posting) return;
    setPosting(true);
    setPostError('');
    try {
      const nextPost = await appendSupabaseFeedPost(userId, {
        hunter: currentUserName,
        rankKey: readProgression().rank,
        avatarUrl: currentUserAvatarUrl,
        displayMode: currentUserDisplayMode,
        content: trimmed,
        milestone: achievement,
        likes: 0,
        comments: 0,
        isClan: false,
      });
      onPublished(nextPost);
      setComposerText('');
      setAchievement(undefined);
      close();
    } catch {
      setPostError('Could not publish your post. Please try again.');
    } finally {
      setPosting(false);
    }
  }

  if (!open) return null;
  return (
    <Popup title="New post" onClose={close}>
      <div className={styles.audience}>
        <Globe2 size={16} aria-hidden /> Visible to hunters in News and on your profile
      </div>
      {achievement && <button type="button" className={a.tag} onClick={()=>setAchievement(undefined)}>Result attached · Remove ×</button>}
      <textarea
        data-focus
        aria-label="Post text"
        className={styles.composerTextarea}
        value={composerText}
        onChange={event => { setComposerText(event.target.value); setPostError(''); }}
        placeholder="Share a workout, win or challenge…"
        disabled={posting}
        rows={4}
      />
      {postError && <p className={styles.error} role="alert">{postError}</p>}
      <div className={styles.composerActions}>
        <button className={styles.secondary} onClick={close} type="button">Cancel</button>
        <button className={styles.primary} type="button" onClick={() => void handleSubmitPost()}
          disabled={!composerText.trim() || posting}>
          <Send size={16} aria-hidden />{posting ? 'Posting…' : 'Post'}
        </button>
      </div>
    </Popup>
  );
}
