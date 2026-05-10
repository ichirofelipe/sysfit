import { useCallback, useEffect, useRef, useState } from 'react';
import { getRankTheme } from '../../lib/rankColors';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  fetchChatMessages,
  sendChatMessage,
  subscribeToChatChannel,
  unsubscribeFromChatChannel,
  type ChatChannelType,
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
}

type ChatTab = 'clan' | 'friends' | 'public';

interface ChatTabConfig {
  id: ChatTab;
  label: string;
  color: string;
  sub: string;
}

const TABS: ChatTabConfig[] = [
  { id: 'clan', label: 'Clan', color: '#ffc040', sub: 'Clan chat' },
  { id: 'friends', label: 'Friends', color: '#00b8ff', sub: 'Direct messages' },
  { id: 'public', label: 'Public', color: '#9040d0', sub: 'Global chat' },
];

/** Channels that are fully implemented. Others show a "coming soon" state. */
const LIVE_CHANNELS: Set<ChatTab> = new Set(['public', 'clan']);

function getChannelId(tab: ChatTab, clanId?: string | null): string {
  // Public uses a single global channel
  if (tab === 'public') return 'global';
  if (tab === 'clan' && clanId) return clanId;
  // Clan and friends channels require additional context (clan ID, friend pair)
  // For now, return placeholder — these will be connected once clan/friend systems are ready
  return `${tab}-placeholder`;
}

export function FloatingChat({ rankColor, rankKey, visible }: FloatingChatProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ChatTab>('public');
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [clanChannelId, setClanChannelId] = useState<string | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<ReturnType<typeof subscribeToChatChannel>>(null);

  const currentUser = useAuthStore((state) => state.currentUser);
  const headColor = rankColor || getRankTheme(rankKey).c;
  const activeTabConfig = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];
  const canSend = draft.trim().length > 0 && !sending;
  const isLive = LIVE_CHANNELS.has(activeTab)
    && isSupabaseConfigured()
    && (activeTab !== 'clan' || Boolean(clanChannelId));

  useEffect(() => {
    if (!visible || !currentUser?.id) {
      setClanChannelId(null);
      return;
    }

    let cancelled = false;
    services.social.getMyClanSummary()
      .then((clan) => {
        if (!cancelled) setClanChannelId(clan?.id ?? null);
      })
      .catch(() => {
        if (!cancelled) setClanChannelId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, visible]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (!open) return;
    const list = messageListRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages.length, activeTab, open]);

  // Load messages + subscribe when tab changes or panel opens
  const loadAndSubscribe = useCallback(async () => {
    if (!open || !isLive) return;

    setLoading(true);
    const channelId = getChannelId(activeTab, clanChannelId);

    try {
      const fetched = await fetchChatMessages(activeTab as ChatChannelType, channelId);
      setMessages(fetched);
    } catch {
      setMessages([]);
    }
    setLoading(false);

    // Subscribe to real-time
    const sub = subscribeToChatChannel(
      activeTab as ChatChannelType,
      channelId,
      (newMsg) => {
        setMessages((prev) => {
          // Avoid duplicates
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
        if (!newMsg.isMine) {
          setUnreadCount((prev) => prev + 1);
        }
      },
    );
    channelRef.current = sub;
  }, [open, activeTab, isLive, clanChannelId]);

  useEffect(() => {
    loadAndSubscribe();
    return () => {
      unsubscribeFromChatChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [loadAndSubscribe]);

  // Clear unread when opening
  useEffect(() => {
    if (open) setUnreadCount(0);
  }, [open]);

  async function handleSend() {
    if (!canSend || !isLive) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);

    const channelId = getChannelId(activeTab, clanChannelId);
    const sent = await sendChatMessage(activeTab as ChatChannelType, channelId, text);
    if (sent) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === sent.id)) return prev;
        return [...prev, sent];
      });
    }
    setSending(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (!visible) return null;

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
          <svg width="25" height="25" viewBox="0 0 25 25" fill="none" aria-hidden="true">
            <path
              d="M4 5.5 H21 V16 H10 L5 20 V16 H4 Z"
              stroke="#fff"
              strokeWidth="1.6"
              strokeLinejoin="round"
              fill="rgba(255,255,255,0.08)"
            />
            <path d="M8 10 H17 M8 13 H14" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </span>
        {unreadCount > 0 && (
          <span className={styles.unreadBadge}>{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>
    );
  }

  return (
    <div className={styles.overlay}>
      <button
        type="button"
        className={styles.scrim}
        aria-label="Close chat"
        onClick={() => setOpen(false)}
      />
      <section
        className={styles.panel}
        style={{
          borderColor: `${activeTabConfig.color}55`,
          backgroundImage: `linear-gradient(180deg, ${activeTabConfig.color}1f 0%, var(--color-bg2) 34%, var(--color-bg2) 100%)`,
        }}
      >
        <header className={styles.panelHeader} style={{ borderBottomColor: `${activeTabConfig.color}25` }}>
          <span className={styles.handle} />
          <button type="button" className={styles.closeBtn} onClick={() => setOpen(false)} aria-label="Close chat">
            x
          </button>
        </header>

        <nav className={styles.tabs} aria-label="Chat channels">
          {TABS.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                className={`${styles.tab} ${selected ? styles.tabActive : ''}`}
                style={{
                  color: selected ? tab.color : undefined,
                  borderBottomColor: selected ? tab.color : 'transparent',
                  background: selected ? `${tab.color}12` : undefined,
                }}
                onClick={() => {
                  setActiveTab(tab.id);
                  setMessages([]);
                }}
              >
                <span className={styles.tabLabel}>{tab.label}</span>
                <span className={styles.tabSub}>{tab.sub}</span>
              </button>
            );
          })}
        </nav>

        <div ref={messageListRef} className={styles.messageList}>
          {!isLive ? (
            /* Coming soon state for channels not yet connected */
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                {activeTab === 'clan' ? '\u{2694}️' : '\u{1F465}'}
              </div>
              <div className={styles.emptyTitle}>
                {activeTab === 'clan' ? 'Clan chat' : 'Friends chat'}
              </div>
              <div className={styles.emptySub}>
                {activeTab === 'clan'
                  ? 'Join or create a clan to start chatting with your team.'
                  : 'Friend messaging is coming soon. Stay tuned!'}
              </div>
            </div>
          ) : loading ? (
            <div className={styles.emptyState}>
              <div className={styles.emptySub}>Loading messages...</div>
            </div>
          ) : messages.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>{'\u{1F4AC}'}</div>
              <div className={styles.emptyTitle}>No messages yet</div>
              <div className={styles.emptySub}>Be the first to say something.</div>
            </div>
          ) : (
            messages.map((message) => {
              const rankTheme = getRankTheme(message.senderRank);
              return (
                <div
                  key={message.id}
                  className={`${styles.messageRow} ${message.isMine ? styles.messageMine : styles.messageOther}`}
                >
                  {!message.isMine && (
                    <div className={styles.messageAvatar}>
                      <HunterIdentityBadge
                        rank={message.senderRank}
                        avatarUrl={message.avatarUrl}
                        displayMode={message.displayMode}
                        size={26}
                        animated={false}
                        alt={`${message.senderName} avatar`}
                      />
                    </div>
                  )}
                  <div className={styles.messageStack}>
                    {!message.isMine && (
                      <div className={styles.sender} style={{ color: rankTheme.c }}>
                        {message.senderName}
                      </div>
                    )}
                    <div
                      className={`${styles.bubble} ${message.isMine ? styles.bubbleMine : styles.bubbleOther}`}
                      style={
                        message.isMine
                          ? {
                              background: `linear-gradient(135deg, ${activeTabConfig.color}cc, ${activeTabConfig.color}77)`,
                              boxShadow: `0 0 16px ${activeTabConfig.color}22`,
                            }
                          : { borderColor: `${rankTheme.c}20` }
                      }
                    >
                      {message.message}
                    </div>
                    <div className={styles.time}>
                      {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <footer className={styles.composer}>
          <button type="button" className={styles.attachBtn} aria-label="Attach" disabled={!isLive}>
            +
          </button>
          <div className={styles.inputWrap}>
            <input
              className={styles.input}
              value={draft}
              placeholder={
                isLive
                  ? `Message ${activeTabConfig.label.toLowerCase()}...`
                  : 'Channel not available yet'
              }
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!isLive}
            />
          </div>
          <button
            type="button"
            className={`${styles.sendBtn} ${canSend ? styles.sendBtnActive : ''}`}
            style={
              canSend
                ? {
                    background: `linear-gradient(135deg, ${activeTabConfig.color}, ${activeTabConfig.color}88)`,
                    boxShadow: `0 0 14px ${activeTabConfig.color}50`,
                  }
                : undefined
            }
            disabled={!canSend}
            onClick={handleSend}
            aria-label="Send message"
          >
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
              <path d="M2 12.5 L13 7.5 L2 2.5 L4 7.5 Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
          </button>
        </footer>
      </section>
    </div>
  );
}
