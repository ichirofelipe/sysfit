import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, ScanLines, CornerBrackets, OrnateCard } from '../../components';
import { computeSocialUnlocks } from '../../lib/formulas';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import type { ClanSummary, Rank } from '../../domain/types';
import styles from './Social.module.css';

const RANK_PROGRESSION_MESSAGE: Partial<Record<Rank, string>> = {
  E: 'Complete your Rank D exam to unlock clans. Early community access gives you the push to break through the first grind.',
  D: "You've unlocked the social layer. Join a clan to turn solo training into team momentum.",
  C: 'Clan weekly goals are now active. Every session you contribute moves the whole team forward.',
  B: 'Clan wars unlock at your rank. Your effort now has competitive stakes.',
  A: 'You can create your own clan (Premium). Build a team around your training philosophy.',
};

export function ClanBrowserScreen() {
  const navigate = useNavigate();
  const [clans, setClans] = useState<ClanSummary[]>([]);

  const prog = readProgression();
  const socialUnlocks = computeSocialUnlocks(prog.rank as Rank);
  const rankMessage = RANK_PROGRESSION_MESSAGE[prog.rank as Rank];
  const color = getRankTheme(prog.rank as Rank).c;

  useEffect(() => {
    if (socialUnlocks.canJoinClan) {
      services.social.getClans().then(setClans);
    }
  }, [socialUnlocks.canJoinClan]);

  if (!socialUnlocks.canJoinClan) {
    return (
      <AppShell bottomNav={<BottomNav rankColor={color} />}>
        <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
          <ScanLines />
          <CornerBrackets color={color} />
          <div className={styles.content}>
            <p className={styles.sysTag} style={{ color }}>// Social - clans</p>
            <h1 className={styles.title}>Clan browser</h1>
            <OrnateCard accent={color} style={{ marginTop: 24 }}>
              <div style={{ textAlign: 'center', padding: '20px 16px' }}>
                <svg viewBox="0 0 70 70" style={{ width: 56, height: 56, margin: '0 auto 14px' }}>
                  <polygon points="35,4 64,20 64,50 35,66 6,50 6,20" fill="var(--color-bg1)" stroke={color} strokeWidth="1.5" />
                  <text x="35" y="43" textAnchor="middle" fill={color} fontSize="22" fontFamily="var(--font-num)" fontWeight="500">E</text>
                </svg>
                <p style={{ fontSize: 14, color: '#7ec8e8', fontWeight: 500, marginBottom: 8 }}>Clans unlock at Rank D</p>
                <p style={{ fontSize: 11, color: '#4a4a6a', lineHeight: 1.7, marginBottom: 16 }}>
                  {RANK_PROGRESSION_MESSAGE.E}
                </p>
                <button
                  onClick={() => navigate('/exam/intro')}
                  style={{
                    background: 'var(--color-accent-glow)',
                    border: `0.5px solid ${color}`,
                    borderRadius: 4,
                    padding: '12px 24px',
                    color,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontFamily: 'var(--font-mono)',
                    clipPath: 'polygon(6px 0%, 100% 0%, calc(100% - 6px) 100%, 0% 100%)',
                  }}
                >
                  View rank exam
                </button>
              </div>
            </OrnateCard>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell bottomNav={<BottomNav rankColor={color} />}>
      <div className={styles.screen} style={{ background: 'var(--color-bg0)' }}>
        <ScanLines />
        <CornerBrackets color={color} />
        <div className={styles.content}>
          <p className={styles.sysTag} style={{ color }}>// Social - clans</p>
          <h1 className={styles.title}>Clan browser</h1>

          {socialUnlocks.globalFeedVisible && (
            <OrnateCard accent={color} style={{ marginBottom: 12 }}>
              <div className={styles.card} style={{ marginBottom: 0, background: 'transparent', border: 'none' }}>
                <div className={styles.row} style={{ padding: 0, borderBottom: 'none' }}>
                  <div>
                    <p className={styles.cardTag}>Global layer</p>
                    <p style={{ fontSize: 12, color: '#7ec8e8' }}>Community feed and hall access unlocked.</p>
                  </div>
                  <button className={styles.backLink} onClick={() => navigate('/social/feed')}>
                    Global feed -&gt;
                  </button>
                </div>
              </div>
            </OrnateCard>
          )}

          {rankMessage && (
            <OrnateCard accent={color} style={{ marginBottom: 12 }}>
              <div style={{ padding: '8px 12px' }}>
                <p style={{ fontSize: 10, color: '#00b8ff', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em', marginBottom: 3 }}>
                  RANK {prog.rank} - SOCIAL STATUS
                </p>
                <p style={{ fontSize: 11, color: '#4a4a6a', lineHeight: 1.6 }}>{rankMessage}</p>
              </div>
            </OrnateCard>
          )}

          {socialUnlocks.clanWeeklyGoalsActive && (
            <OrnateCard accent="#00ff88" style={{ marginBottom: 12 }}>
              <div style={{ padding: '6px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <p style={{ fontSize: 10, color: '#00ff88', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>
                  CLAN WEEKLY GOALS - ACTIVE
                </p>
                <span style={{ fontSize: 10, color: '#00ff88' }}>Your sessions count -&gt;</span>
              </div>
            </OrnateCard>
          )}

          <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ opacity: 0.5 }}>■</span> Available clans
          </div>

          <div className={styles.searchBar}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <circle cx="6" cy="6" r="4.5" stroke="#0d2a46" strokeWidth="1.2" />
              <line x1="10" y1="10" x2="13" y2="13" stroke="#0d2a46" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className={styles.searchText}>Search clans...</span>
          </div>

          <div className={styles.clanList}>
            {clans.map((clan) => (
              <OrnateCard key={clan.id} accent={clan.accentColor}>
                <div
                  className={styles.clanItem}
                  style={{ border: 'none', background: 'transparent', padding: 0 }}
                  onClick={() => navigate(`/social/clan/${clan.id}`)}
                >
                  <div
                    className={styles.clanAvatar}
                    style={{ border: `0.5px solid ${clan.accentColor}`, background: `${clan.accentColor}18`, color: clan.accentColor }}
                  >
                    {clan.tag}
                  </div>
                  <div className={styles.clanInfo}>
                    <p className={styles.clanName}>{clan.name}</p>
                    <p className={styles.clanMeta}>{clan.memberCount} members - Avg Rank {clan.avgRank}</p>
                    <div className={styles.clanTags}>
                      <span className={styles.clanTag} style={{ background: `${clan.accentColor}18`, border: `0.5px solid ${clan.accentColor}`, color: clan.accentColor }}>
                        {clan.focus}
                      </span>
                      <span className={styles.clanTag} style={{ background: 'var(--color-bg2)', border: '0.5px solid var(--color-b1)', color: 'var(--color-text-muted)' }}>
                        {clan.membership === 'open' ? 'Open' : 'Invite'}
                      </span>
                    </div>
                  </div>
                  <span className={styles.clanAction} style={{ color: clan.membership === 'open' ? clan.accentColor : 'var(--color-text-muted)' }}>
                    {clan.membership === 'open' ? 'Join -&gt;' : 'Request -&gt;'}
                  </span>
                </div>
              </OrnateCard>
            ))}
          </div>

          <OrnateCard accent={color}>
            <div className={styles.createPrompt} style={{ background: 'transparent', border: 'none', marginBottom: 0 }}>
              <p className={styles.createPromptTitle}>Create your own clan</p>
              <p className={styles.createPromptDesc}>
                {socialUnlocks.canCreateClan
                  ? 'Premium feature - Name your clan, set goals, recruit hunters.'
                  : `Requires Rank A + Premium. Your current rank: ${prog.rank}.`}
              </p>
              <button
                className={styles.createPromptBtn}
                onClick={() => navigate('/social/clan/create')}
                disabled={!socialUnlocks.canCreateClan}
                style={!socialUnlocks.canCreateClan ? { opacity: 0.5 } : undefined}
              >
                {socialUnlocks.canCreateClan ? 'Create clan -&gt;' : 'Reach Rank A to create -&gt;'}
              </button>
            </div>
          </OrnateCard>
        </div>
      </div>
    </AppShell>
  );
}
