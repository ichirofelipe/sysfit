import { useEffect, useRef, useState } from 'react';
import type { Rank } from '../../domain/types';
import { getRankTheme } from '../../lib/rankColors';
import { RankSigil } from '../RankSigil/RankSigil';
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

interface ThreadMessage {
  hunter: string;
  rankKey: Rank;
  time: string;
  text: string;
  mine: boolean;
}

const TABS: ChatTabConfig[] = [
  { id: 'clan', label: 'Clan', color: '#ffc040', sub: 'Iron Republic' },
  { id: 'friends', label: 'Friends', color: '#00b8ff', sub: '4 online' },
  { id: 'public', label: 'Public', color: '#9040d0', sub: 'Global \u00B7 Rank C+' },
];

const THREADS: Record<ChatTab, ThreadMessage[]> = {
  clan: [
    { hunter: 'Kael', rankKey: 'D', time: '12:42', text: 'Weekly volume target \u2014 we need 15k more by Sunday.', mine: false },
    { hunter: 'Mira Sol', rankKey: 'A', time: '12:44', text: 'Got 90 min in the gym now. Pulling some of it.', mine: false },
    { hunter: 'Zara Voss', rankKey: 'B', time: '12:46', text: "War prep tomorrow 8pm. Confirm if you're in.", mine: false },
    { hunter: 'You', rankKey: 'C', time: '12:51', text: 'Confirmed. I can do 2 sessions tomorrow.', mine: true },
    { hunter: 'Kael', rankKey: 'D', time: '12:53', text: '\u{1F525}', mine: false },
  ],
  friends: [
    { hunter: 'Mira Sol', rankKey: 'A', time: '11:20', text: "How's your B exam prep going?", mine: false },
    { hunter: 'You', rankKey: 'C', time: '11:34', text: 'Strength is solid, my mobility is the bottleneck.', mine: true },
    { hunter: 'Mira Sol', rankKey: 'A', time: '11:36', text: 'Try the ankle flow before every session for 2 weeks.', mine: false },
  ],
  public: [
    { hunter: 'IronBjorn', rankKey: 'D', time: '08:02', text: 'anyone else getting matched against B+ in war queue?', mine: false },
    { hunter: 'Hunter_V9', rankKey: 'C', time: '08:04', text: "Yeah it's broken since last patch", mine: false },
    { hunter: 'Tatsu', rankKey: 'B', time: '08:10', text: "It's not broken, you're queuing during peak.", mine: false },
  ],
};

export function FloatingChat({ rankColor, rankKey, visible }: FloatingChatProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ChatTab>('clan');
  const [draft, setDraft] = useState('');
  const messageListRef = useRef<HTMLDivElement | null>(null);

  const headColor = rankColor || getRankTheme(rankKey).c;
  const activeTabConfig = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];
  const activeMessages = THREADS[activeTab];
  const canSend = draft.trim().length > 0;

  useEffect(() => {
    if (!open) return;
    const list = messageListRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [activeMessages.length, activeTab, open]);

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
        <span className={styles.unreadBadge}>3</span>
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
                onClick={() => setActiveTab(tab.id)}
              >
                <span className={styles.tabLabel}>{tab.label}</span>
                <span className={styles.tabSub}>{tab.sub}</span>
              </button>
            );
          })}
        </nav>

        <div ref={messageListRef} className={styles.messageList}>
          {activeMessages.map((message, index) => {
            const rankTheme = getRankTheme(message.rankKey);
            return (
              <div
                key={`${message.hunter}-${message.time}-${index}`}
                className={`${styles.messageRow} ${message.mine ? styles.messageMine : styles.messageOther}`}
              >
                {!message.mine && (
                  <div className={styles.messageAvatar}>
                    <RankSigil rank={message.rankKey} size={26} animated={false} />
                  </div>
                )}
                <div className={styles.messageStack}>
                  {!message.mine && (
                    <div className={styles.sender} style={{ color: rankTheme.c }}>
                      {message.hunter}
                    </div>
                  )}
                  <div
                    className={`${styles.bubble} ${message.mine ? styles.bubbleMine : styles.bubbleOther}`}
                    style={
                      message.mine
                        ? {
                            background: `linear-gradient(135deg, ${activeTabConfig.color}cc, ${activeTabConfig.color}77)`,
                            boxShadow: `0 0 16px ${activeTabConfig.color}22`,
                          }
                        : { borderColor: `${rankTheme.c}20` }
                    }
                  >
                    {message.text}
                  </div>
                  <div className={styles.time}>{message.time}</div>
                </div>
              </div>
            );
          })}

          <div className={styles.typingRow}>
            <span className={styles.typingDot} />
            <span className={`${styles.typingDot} ${styles.typingDot2}`} />
            <span className={`${styles.typingDot} ${styles.typingDot3}`} />
          </div>
        </div>

        <footer className={styles.composer}>
          <button type="button" className={styles.attachBtn} aria-label="Attach">
            +
          </button>
          <div className={styles.inputWrap}>
            <input
              className={styles.input}
              value={draft}
              placeholder={`Message ${activeTabConfig.label.toLowerCase()}...`}
              onChange={(event) => setDraft(event.target.value)}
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
            onClick={() => setDraft('')}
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
