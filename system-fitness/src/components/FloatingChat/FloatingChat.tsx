import { ModerationMenu } from '../Moderation';
import { MessageBody,StickerDraft,Stickers } from '../Stickers';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Globe2, Hand, MessagesSquare, MessageSquareMore, Send, Shield, Users, WifiOff, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Popup } from '../Popup/Popup';
import { PopupEmpty, PopupTabs } from '../Popup/PopupContent';
import { getRankTheme } from '../../lib/rankColors';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  fetchChatMessages,
  sendChatMessage,
  subscribeToChatChannel,
  unsubscribeFromChatChannel,
  fetchChatContacts,
  type ChatContact,
  type ChatMessage,
} from '../../services/supabaseChat';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import { HunterIdentityBadge } from '../HunterIdentityBadge/HunterIdentityBadge';
import styles from './FloatingChat.module.css';

interface FloatingChatProps {
  rankColor: string;
  rankKey: string;
  visible: boolean;
  toolbar?: boolean;
}

type ChatTab = 'clan' | 'friends' | 'public';

const TABS = [
  { id: 'clan', label: 'Clan', icon: Shield },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'public', label: 'Public', icon: Globe2 },
] as const;

export function FloatingChat({ rankColor, rankKey, visible, toolbar }: FloatingChatProps) {
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const refresh=()=>setRevision(n=>n+1);
    window.addEventListener('sysfit:blocks',refresh);
    return ()=>window.removeEventListener('sysfit:blocks',refresh);
  },[]);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ChatTab>('public');
  const userId = useAuthStore(s => s.currentUser?.id);
  const headColor = rankColor || getRankTheme(rankKey).c;
  const close = () => setOpen(false);

  useEffect(() => {
    function openClan() {
      setActiveTab('clan');
      setOpen(true);
    }
    function openFriends(){setActiveTab('friends');setOpen(true);}
    window.addEventListener('sysfit:friends',openFriends);
    function openChat() { setOpen(true); }
    window.addEventListener('sysfit:chat', openChat);
    window.addEventListener('sysfit:clan-chat', openClan);
    return () => {
      window.removeEventListener('sysfit:friends',openFriends);
      window.removeEventListener('sysfit:chat', openChat);
      window.removeEventListener('sysfit:clan-chat', openClan);
    };
  }, []);

  if (!visible || (toolbar && !open)) return null;

  if (!open) {
    return (
      <button
        type="button"
        className={styles.chatHeadWrap}
        aria-label="Open chat"
        onClick={() => setOpen(true)}
      >
        <span
          className={styles.headGlow}
          style={{ background: `radial-gradient(circle, ${headColor}55 0%, transparent 70%)` }}
        />
        <span
          className={styles.headButton}
          style={{
            background: `linear-gradient(135deg, ${headColor}ee, ${headColor}88)`,
            borderColor: headColor,
            boxShadow: `0 0 24px ${headColor}55`,
          }}
        >
          <MessagesSquare size={25} aria-hidden />
        </span>
      </button>
    );
  }

  return (
    <Popup title="Hunter chat" icon={<MessagesSquare size={24} />} closeLabel="Close chat"
      onClose={close} bodyClassName={styles.chat}>
      <PopupTabs label="Chat channels" options={TABS} value={activeTab} onChange={setActiveTab} />
      {activeTab !== 'friends' && userId && <Link className={styles.rooms} to={activeTab==='clan'?'/rooms/clan':'/rooms'} onClick={close}>
        {activeTab==='clan'?'Enter clan room':'Browse voice rooms'} <ChevronRight size={16}/>
      </Link>}
      {userId && isSupabaseConfigured()
        ? <ChannelPicker key={userId + activeTab + revision} tab={activeTab} onClose={close} />
        : <PopupEmpty icon={MessagesSquare} title="Chat unavailable">Sign in to use chat.</PopupEmpty>}
    </Popup>
  );
}

function ChannelPicker({ tab, onClose }: { tab: ChatTab; onClose: () => void }) {
  const [contacts, setContacts] = useState<ChatContact[] | null>(null);
  const [selected, setSelected] = useState<ChatContact | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (tab === 'public') return;
    let active = true;
    const request = tab === 'friends' ? fetchChatContacts() :
      services.social.getMyClanSummary().then(clan => clan ? [{ id: clan.id, name: clan.name, channel_id: clan.id }] : []);
    request.then(rows => { if (active) setContacts(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [tab, attempt]);

  if (tab === 'public') return <Conversation tab={tab} channelId="global" name="public chat" />;
  if (failed) return <PopupEmpty icon={WifiOff} title="Couldn’t load channels"
    action={<button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Try again</button>}>
    Check your connection and try again.
  </PopupEmpty>;
  if (!contacts) return <p role="status" className={styles.loading}>Loading channels…</p>;
  if (!contacts.length) return tab === 'clan'
    ? <PopupEmpty icon={Shield} title="Find your clan"
        action={<Link to="/social/clans" onClick={onClose}>Browse clans <ChevronRight size={16} /></Link>}>
        Join a clan to plan training and chat with your team.
      </PopupEmpty>
    : <PopupEmpty icon={Users} title="No friends yet"
        action={<Link to="/feed" onClick={onClose}>Explore News <ChevronRight size={16} /></Link>}>
        Follow each other to start a private chat. You both need Rank D or higher.
      </PopupEmpty>;

  const channel = tab === 'clan' ? contacts[0] : selected;
  if (!channel) return <div className={styles.contacts} aria-label="Choose friend" role="group">
    {contacts.map(friend => (
      <button type="button" key={friend.id} onClick={() => setSelected(friend)}>
        <span aria-hidden>{friend.name.slice(0, 1).toUpperCase()}</span>
        <strong>{friend.name}</strong>
        <small>#{friend.id.slice(0, 6)}</small>
        <ChevronRight size={18} aria-hidden />
      </button>
    ))}
  </div>;
  return <>
    <div className={styles.recipient}>
      {tab === 'friends'
        ? <button type="button" aria-label="Back to friends" onClick={() => setSelected(null)}><ArrowLeft size={18} /></button>
        : <Shield size={17} aria-hidden />}
      <strong>{channel.name}</strong>
      {tab === 'friends' && <small>#{channel.id.slice(0, 6)}</small>}
    </div>
    <Conversation key={channel.channel_id} channelId={channel.channel_id} tab={tab} name={channel.name} />
  </>;
}

function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]) {
  return [...new Map([...existing, ...incoming].map(m => [m.id, m])).values()]
    .sort((a,b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

// Remount per channel so drafts, late responses and subscriptions cannot cross conversations.
function Conversation({ tab, channelId, name }: { tab: ChatTab; channelId: string; name: string }) {
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const canSend = draft.trim().length > 0 && !sending;
  const [historyFailed, setHistoryFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const followLatest = useRef(true);

  const [older,setOlder]=useState<ChatMessage>();
  const [paging,setPaging]=useState(false);
  const [olderError,setOlderError]=useState(false);
  const anchor=useRef<number|null>(null);
  async function earlier(){
    if(!older || paging)return;
    setPaging(true);setOlderError(false);
    try {
      const rows=await fetchChatMessages(tab,channelId,older);
      const list=messageListRef.current;
      if(list)anchor.current=list.scrollHeight-list.scrollTop;
      followLatest.current=false;
      setOlder(rows.length===50?rows[0]:undefined);
      setMessages(prev=>mergeMessages(prev,rows));
    }catch{setOlderError(true);}
    finally{setPaging(false);}
  }

  function suggest(message: string) {
    setDraft(message);
    input.current?.focus();
  }

  useEffect(() => {
    const list = messageListRef.current;
    if(list && anchor.current!==null){
      list.scrollTop=list.scrollHeight-anchor.current;
      anchor.current=null;
    } else if (list && messages.length && followLatest.current) list.scrollTop = list.scrollHeight;
  }, [messages, loading]);

  useEffect(() => {
    let active = true;
    const channel = subscribeToChatChannel(tab, channelId, message => {
      if (active) setMessages(prev => mergeMessages(prev, [message]));
    });
    fetchChatMessages(tab, channelId).then(rows => {
      if (active) {
        setOlder(rows.length===50?rows[0]:undefined);
        setMessages(prev => mergeMessages(prev, rows));
      }
    }).catch(() => {
      if (active) setHistoryFailed(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      unsubscribeFromChatChannel(channel);
    };
  }, [tab, channelId, attempt]);

  async function handleSend() {
    if (!canSend) return;
    setSending(true);
    setError('');
    try {
      const sent = await sendChatMessage(tab, channelId, draft.trim());
      if (!sent) throw new Error();
      followLatest.current = true;
      setMessages(prev => mergeMessages(prev, [sent]));
      setDraft('');
    } catch {
      setError('Message not sent. Check your connection and channel access, then retry.');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSend();
    }
  }

  return <>
    <div ref={messageListRef} className={styles.history} role="log" aria-label="Messages"
      onScroll={({ currentTarget: list }) => {
        followLatest.current = list.scrollHeight - list.clientHeight - list.scrollTop < 48;
      }}>
      {loading && <p className={styles.loading} role="status">Loading messages…</p>}
      {older && <button type="button" disabled={paging} className={styles.loading} onClick={earlier}>
        {paging?'Loading history…':olderError?'Could not load earlier messages · Retry':'Load earlier messages'}
      </button>}
      {historyFailed && <p role="alert" className={styles.error}>
        Couldn’t load chat history. <button type="button" onClick={() => {
          setHistoryFailed(false);
          setLoading(true);
          setAttempt(n => n + 1);
        }}>Try again</button>
      </p>}
      {!loading && !historyFailed && !messages.length && (
        <PopupEmpty icon={MessageSquareMore} title="Start the conversation"
          action={tab === 'public' && !draft && <>
            <button type="button" onClick={() => suggest('Hey, hunters! 👋')}><Hand size={16} />Say hello</button>
            <button type="button" onClick={() => suggest('Who’s training today?')}><Zap size={16} />Talk training</button>
          </>}>
          <img src="/arena/icon-13.webp" width="72" alt="" style={{margin:'0 auto 8px'}}/>
          {tab === 'public' ? 'Say hi or share today’s training goal with other hunters.'
            : tab === 'clan' ? 'Send the first message to your clan.' : 'Send a direct message to ' + name + '.'}
        </PopupEmpty>
      )}
      {messages.map(message => (
        <div key={message.id} className={message.isMine ? styles.mine : styles.other}>
          {!message.isMine && <HunterIdentityBadge rank={message.senderRank}
            avatarUrl={message.avatarUrl} displayMode={message.displayMode} size={32}
            animated={false} alt={message.senderName + ' avatar'} />}
          <div className={styles.stack}>
            {!message.isMine && <strong>{message.senderName}</strong>}
            <p><MessageBody text={message.message}/></p>
            <time dateTime={message.createdAt}>
              {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              <ModerationMenu kind="message" mine={message.isMine} id={message.id} name={message.senderName}
                author={message.senderId} onDelete={()=>setMessages(list=>list.filter(m=>m.id!==message.id))}/>
            </time>
          </div>
        </div>
      ))}
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <Stickers choose={setDraft} disabled={sending || !!draft.trim()}/>
    <div className={styles.composer}>
      <StickerDraft text={draft} clear={()=>setDraft('')} disabled={sending}>
        <input ref={input} value={draft} maxLength={1000} aria-label="Message"
          placeholder={'Message ' + name + '…'} enterKeyHint="send"
          onChange={event => setDraft(event.target.value)} onKeyDown={handleKeyDown} readOnly={sending} />
      </StickerDraft>
      <button type="button" disabled={!canSend} onClick={handleSend} aria-label="Send message">
        <Send size={19} aria-hidden />
      </button>
    </div>
  </>;
}
