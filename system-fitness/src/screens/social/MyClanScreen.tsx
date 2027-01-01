import {ClanOffice} from './ClanOffice';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { computeSocialUnlocks } from '../../lib/formulas';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, HunterIdentityBadge, OrnateCard } from '../../components';
import type { ClanProfile, Rank } from '../../domain/types';
import { CLAN_MEMBER_LIMIT } from '../../lib/clanConfig';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './MyClanScreen.module.css';

type RosterMember = {
  name: string;
  rank: Rank;
  role: string;
  sessions: number;
  userId?: string;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  isCurrentUser?: boolean;
};

const FALLBACK_CLAN_RANK = {
  tier: 'Patrol',
  xp: 0,
  xpToNext: 500,
};

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function buildRoster(clan: ClanProfile, currentUserId: string | undefined): RosterMember[] {
  return clan.topMembers.map((member) => ({
    name: member.name,
    rank: member.rank,
    role: member.isLeader ? 'President' : member.isVicePresident ? 'VP' : 'Member',
    sessions: member.sessions,
    userId: member.userId,
    avatarUrl: member.avatarUrl,
    displayMode: member.displayMode,
    isCurrentUser: Boolean(currentUserId && member.userId === currentUserId),
  }));
}

export function MyClanScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const progression = readProgression();
  const playerRank = progression.rank as Rank;
  const unlocks = computeSocialUnlocks(playerRank);
  const bottomNavColor = getRankTheme(playerRank).c;

  const [emblemStatus,setEmblemStatus]=useState('');
  const [clan, setClan] = useState<ClanProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const [failure,setFailure]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(() => {
    let cancelled = false;

    async function loadClan() {
      try {
        const profile = await services.social.getMyClanProfile();
        if (!cancelled) {
          setClan(profile);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setFailure(true);setClan(null);
          setLoading(false);
        }
      }
    }

    void loadClan();
    return () => {
      cancelled = true;
    };
  }, [revision]);
  if(failure)return <button className={styles.backLink} onClick={()=>{setFailure(false);setLoading(true);setRevision(n=>n+1);}}>Unable to load your clan · Retry</button>;

  if (loading) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <div className={styles.content}>
            <OrnateCard accent={bottomNavColor}>
              <div className={styles.loadingText}>Loading clan uplink...</div>
            </OrnateCard>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!clan) {
    return (
      <AppShell>
        <div className={styles.screen}>
          <div className={styles.content}>
            <button className={styles.backLink} onClick={() => navigate('/profile')} type="button">{'<-'} Profile</button>
            <OrnateCard accent={bottomNavColor}>
              <div className={styles.loadingText}>No clan linked to this hunter yet.</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'center' }}>
                <button className={styles.warButton} style={{ borderColor: `${bottomNavColor}50`, color: bottomNavColor }} onClick={() => navigate('/social/clans')} type="button">
                  Browse Clans
                </button>
                {unlocks.canCreateClan && <button className={styles.chatButton} style={{ background: `linear-gradient(135deg, ${bottomNavColor}cc, ${bottomNavColor}77)` }} onClick={() => navigate('/social/clan/create')} type="button">
                  Create Clan
                </button>}
              </div>
            </OrnateCard>
          </div>
        </div>
      </AppShell>
    );
  }

  const clanRank = clan.clanRank ?? FALLBACK_CLAN_RANK;
  const color = clan.accentColor || getRankTheme(clan.avgRank).c;
  const rankProgress = clampPercent((clanRank.xp / Math.max(1, clanRank.xpToNext)) * 100);
  const xpRemaining = Math.max(0, clanRank.xpToNext - clanRank.xp);
  const weeklySessions = clan.weeklyGoal.current;
  const roster = buildRoster(clan, currentUser?.id);
  const motto = clan.focus ? `"${clan.focus}"` : '"Forged. Tested. Unbroken."';

  const stats = [
    ['MEMBERS', `${clan.memberCount}/${CLAN_MEMBER_LIMIT}`, color],
    ['SESSIONS', `${weeklySessions}`, '#00ff88'],
    ['AVG RANK', clan.avgRank, '#00b8ff'],
    ['CLAN XP', clanRank.xp.toLocaleString(), '#ffc040'],
  ] as const;

  return (
    <AppShell>
      <div
        className={styles.screen}
        style={{
          background: `radial-gradient(ellipse 80% 60% at 50% 0%, ${color}18 0%, transparent 65%), var(--color-bg1)`,
        }}
      >
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate('/profile')} type="button">{'<-'} Profile</button>

          <section className={styles.banner} style={{ borderColor: `${color}55`, boxShadow: `0 0 30px ${color}25 inset` }}>
            <div className={styles.bannerLine} style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)` }} />
            <div className={styles.bannerTop}>
              <div
                className={styles.clanSigil}
                style={{
                  background: `radial-gradient(circle, ${color}55, ${color}10)`,
                  borderColor: color,
                  color,
                  textShadow: `0 0 16px ${color}`,
                }}
              >
                <img width="58" src={'/arena/icon-'+(clan.emblem??4)+'.webp'} alt={clan.tag}/>
              </div>
              <div className={styles.bannerCopy}>
                <div className={styles.tierLabel} style={{ color }}>
                  {clanRank.tier}
                </div>
                <h1 className={styles.clanName} style={{ textShadow: `0 0 16px ${color}50` }}>{clan.name}</h1>
                <div className={styles.motto} style={{ color: `${color}cc` }}>{motto}</div>
              </div>
            </div>

            <ClanOffice clan={clan} refresh={()=>{setLoading(true);setRevision(n=>n+1);}}/>
            {currentUser && clan.leaderId===currentUser.id && <details>
              <summary>Choose clan emblem</summary>
              <div style={{display:'flex',flexWrap:'wrap',gap:5,marginBlock:12}}>
                {['Wolf','Dragon','Serpent','Falcon','Lion','Raven','Stag','Phoenix'].map((name,i)=>
                  <button key={name} aria-pressed={clan.emblem===i+4} aria-label={name} disabled={emblemStatus==='Saving…'}
                    style={{background:'#102342',border:clan.emblem===i+4?'1px solid cyan':'1px solid #345',borderRadius:9}}
                    onClick={async()=>{
                      setEmblemStatus('Saving…');
                      const {error}=await getSupabaseBrowserClient().rpc('set_clan_emblem',{icon:i+4});
                      if(!error)setClan({...clan,emblem:i+4});
                      setEmblemStatus(error?'Unable to change emblem. Try again.':'Emblem saved.');
                    }}><img width="48" src={'/arena/icon-'+(i+4)+'.webp'} alt=""/></button>)}
              </div>
              <p role="status">{emblemStatus}</p>
            </details>}
            <div className={styles.rankBlock}>
              <div className={styles.rankMeta}>
                <div className={styles.rankLabelRow}>
                  <span className={styles.rankLabel}>CLAN RANK</span>
                  <span className={styles.rankBadge} style={{ background: `${color}30`, borderColor: color, color }}>{clan.avgRank}</span>
                </div>
                <span className={styles.xpText}>{clanRank.xp.toLocaleString()} / {clanRank.xpToNext.toLocaleString()}</span>
              </div>
              <div className={styles.xpTrack} style={{ borderColor: `${color}30` }}>
                <div
                  className={styles.xpFill}
                  style={{ width: `${rankProgress}%`, background: `linear-gradient(90deg, ${color}aa, ${color})`, boxShadow: `0 0 8px ${color}` }}
                />
                {[25, 50, 75].map((tick) => (
                  <span key={tick} className={styles.xpTick} style={{ left: `${tick}%` }} />
                ))}
              </div>
              <div className={styles.rankFooter}>
                <span style={{ color }}>{rankProgress}% to next tier</span>
                <span>+{xpRemaining.toLocaleString()} to ascend</span>
              </div>
            </div>
          </section>

          <div className={styles.statsGrid}>
            {stats.map(([label, value, statColor]) => (
              <div key={label} className={styles.statCell} style={{ background: `${statColor}10`, borderColor: `${statColor}40` }}>
                <div className={styles.statValue} style={{ color: statColor }}>{value}</div>
                <div className={styles.statLabel}>{label}</div>
              </div>
            ))}
          </div>

          <div className={styles.sectionTag} style={{ color }}>{'// Clan missions - weekly'}</div>
          <div className={styles.missionCard} style={{ borderColor: `${color}30`, opacity: 0.9 }}>
            <div className={styles.missionTop}>
              <div className={styles.missionCopy}>
                <div className={styles.missionTitle}>{clan.weeklyGoal.label}</div>
                <div className={styles.missionSub}>
                  {unlocks.clanWeeklyGoalsActive
                    ? weeklySessions >= clan.weeklyGoal.target ? 'Weekly goal complete' : 'Your first full session each day counts. Resets Monday at 00:00 UTC+8.'
                    : 'Reach Rank C to contribute.'}
                </div>
              </div>
              <div className={styles.missionReward} style={{ color }}>{weeklySessions} / {clan.weeklyGoal.target}</div>
            </div>
          </div>

          <div className={styles.sectionTag} style={{ color }}>{`// Roster - ${roster.length} members`}</div>
          <div className={styles.roster}>
            {roster.map((member, index) => {
              const memberColor = getRankTheme(member.rank).c;
              return (
                <div
                  key={`${member.name}-${index}`}
                  className={styles.memberRow}
                  style={{
                    borderBottomColor: index < roster.length - 1 ? 'var(--color-b1)' : 'transparent',
                    background: member.isCurrentUser ? `${color}10` : 'transparent',
                  }}
                >
                  <HunterIdentityBadge
                    rank={member.rank}
                    avatarUrl={member.avatarUrl}
                    displayMode={member.displayMode}
                    size={28}
                    animated={false}
                    alt={`${member.name} avatar`}
                  />
                  <div className={styles.memberInfo}>
                    <div className={styles.memberNameRow}>
                      <span className={styles.memberName}>{member.name}</span>
                      {member.isCurrentUser && <span className={styles.youBadge} style={{ color, borderColor: color }}>YOU</span>}
                    </div>
                    <div className={styles.memberRole}>{member.role.toUpperCase()}</div>
                  </div>
                  <div className={styles.memberContribution}>
                    <div className={styles.memberXp} style={{ color: memberColor }}>{member.sessions.toLocaleString()}</div>
                    <div className={styles.memberXpLabel}>SESSIONS</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.actions}>
            <button className={styles.chatButton} style={{ background: `linear-gradient(135deg, ${color}cc, ${color}77)`, boxShadow: `0 0 18px ${color}40` }} type="button" onClick={() => window.dispatchEvent(new Event('sysfit:clan-chat'))}>
              CLAN CHAT
            </button>
            <button
              className={styles.warButton}
              style={{ borderColor: `${color}50`, color }}
              disabled={!unlocks.canAccessLeaderboard}
              onClick={() => navigate(`/social/clan/${clan.id}/wars`)}
              type="button"
            >
              {unlocks.canAccessLeaderboard ? 'WAR ROOM' : 'RANK B REQUIRED'}
            </button>
          </div>

          <div className={styles.bottomSpacer} />
        </div>
      </div>
    </AppShell>
  );
}
