import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, CornerBrackets, OrnateCard, RankSigil, ScanLines } from '../../components';
import type { ClanProfile, Rank } from '../../domain/types';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './MyClanScreen.module.css';

type ClanMission = {
  id: string;
  title: string;
  sub: string;
  progress: number;
  reward: string;
  color: string;
  active: boolean;
};

type RosterMember = {
  name: string;
  rank: Rank;
  role: string;
  status: 'online' | 'offline';
  contribution: number;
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

function formatCompactVolume(value: number): string {
  if (value >= 1000) return `${Math.round(value / 1000)}k`;
  return value.toLocaleString();
}

function buildClanMissions(clan: ClanProfile, volumeKg: number): ClanMission[] {
  const strengthMembers = Math.min(5, Math.max(1, clan.topMembers.length));

  return [
    {
      id: 'cm1',
      title: 'Weekly volume - 200,000 kg',
      sub: 'Group strength target',
      progress: clampPercent((volumeKg / 200000) * 100),
      reward: '+1,200 clan XP',
      color: '#ffc040',
      active: true,
    },
    {
      id: 'cm2',
      title: '5 members complete strength',
      sub: `${strengthMembers} of 5 done - ${Math.max(0, 5 - strengthMembers)} remaining`,
      progress: clampPercent((strengthMembers / 5) * 100),
      reward: '+800 clan XP',
      color: '#00ff88',
      active: true,
    },
    {
      id: 'cm3',
      title: 'Clan War Season 3 prep',
      sub: 'Sparring sessions - optional',
      progress: 35,
      reward: '+2,400 clan XP',
      color: '#9040d0',
      active: true,
    },
    {
      id: 'cm4',
      title: 'Recruit a Rank C+ hunter',
      sub: 'Locked - officers only',
      progress: 0,
      reward: '+500 clan XP',
      color: '#6a7aaa',
      active: false,
    },
  ];
}

function buildRoster(clan: ClanProfile, currentUserName: string, currentRank: Rank): RosterMember[] {
  const roster: RosterMember[] = clan.topMembers.map((member, index) => ({
    name: member.name,
    rank: member.rank,
    role: member.name === clan.leader.name ? 'Founder' : index < 2 ? 'Officer' : 'Member',
    status: index < 4 ? 'online' : 'offline',
    contribution: Math.max(1000, member.sessions * 540),
    isCurrentUser: member.name.toLowerCase() === currentUserName.toLowerCase(),
  }));

  if (!roster.some((member) => member.isCurrentUser)) {
    roster.splice(Math.min(3, roster.length), 0, {
      name: 'You',
      rank: currentRank,
      role: 'Member',
      status: 'online',
      contribution: Math.max(1200, Math.round((clan.weeklyGoal.current || 1) * 115)),
      isCurrentUser: true,
    });
  }

  return roster;
}

export function MyClanScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);
  const progression = readProgression();
  const playerRank = progression.rank as Rank;
  const bottomNavColor = getRankTheme(playerRank).c;

  const [clan, setClan] = useState<ClanProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadClan() {
      try {
        const clans = await services.social.getClans();
        const firstClan = clans[0];
        if (!firstClan) {
          if (!cancelled) {
            setClan(null);
            setLoading(false);
          }
          return;
        }

        const profile = await services.social.getClanProfile(firstClan.id);
        if (!cancelled) {
          setClan(profile);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setClan(null);
          setLoading(false);
        }
      }
    }

    void loadClan();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <AppShell bottomNav={<BottomNav rankColor={bottomNavColor} />}>
        <div className={styles.screen}>
          <ScanLines />
          <CornerBrackets color={`${bottomNavColor}40`} />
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
      <AppShell bottomNav={<BottomNav rankColor={bottomNavColor} />}>
        <div className={styles.screen}>
          <ScanLines />
          <CornerBrackets color={`${bottomNavColor}40`} />
          <div className={styles.content}>
            <button className={styles.backLink} onClick={() => navigate('/profile')} type="button">{'<-'} Profile</button>
            <OrnateCard accent={bottomNavColor}>
              <div className={styles.loadingText}>No clan linked to this hunter yet.</div>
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
  const weeklySessions = clan.weeklyGoal.current || clan.topMembers.reduce((sum, member) => sum + member.sessions, 0);
  const volumeKg = Math.max(184200, weeklySessions * 4385);
  const currentUserName = currentUser?.name?.trim() || 'You';
  const roster = buildRoster(clan, currentUserName, playerRank);
  const onlineCount = roster.filter((member) => member.status === 'online').length;
  const missions = buildClanMissions(clan, volumeKg);
  const motto = clan.focus ? `"${clan.focus}"` : '"Forged. Tested. Unbroken."';

  const stats = [
    ['MEMBERS', `${onlineCount}/${clan.memberCount}`, color],
    ['SESSIONS', `${weeklySessions}`, '#00ff88'],
    ['VOLUME', formatCompactVolume(volumeKg), '#00b8ff'],
    ['W-L', '14-3', '#ffc040'],
  ] as const;

  return (
    <AppShell bottomNav={<BottomNav rankColor={bottomNavColor} />}>
      <div
        className={styles.screen}
        style={{
          background: `radial-gradient(ellipse 80% 60% at 50% 0%, ${color}18 0%, transparent 65%), var(--color-bg1)`,
        }}
      >
        <ScanLines />
        <CornerBrackets color={`${color}40`} />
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
                {clan.tag.substring(0, 2).toUpperCase()}
              </div>
              <div className={styles.bannerCopy}>
                <div className={styles.tierLabel} style={{ color }}>
                  Tier III - {clanRank.tier}
                </div>
                <h1 className={styles.clanName} style={{ textShadow: `0 0 16px ${color}50` }}>{clan.name}</h1>
                <div className={styles.motto} style={{ color: `${color}cc` }}>{motto}</div>
              </div>
            </div>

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
          <div className={styles.missionList}>
            {missions.map((mission) => (
              <div
                key={mission.id}
                className={styles.missionCard}
                style={{
                  borderColor: `${mission.color}${mission.active ? '40' : '20'}`,
                  opacity: mission.active ? 1 : 0.5,
                }}
              >
                <div className={styles.missionTop}>
                  <div className={styles.missionCopy}>
                    <div className={styles.missionTitle}>{mission.title}</div>
                    <div className={styles.missionSub}>{mission.sub}</div>
                  </div>
                  <div className={styles.missionReward} style={{ color: mission.color }}>{mission.reward}</div>
                </div>
                <div className={styles.missionTrack}>
                  <div
                    className={styles.missionFill}
                    style={{ width: `${mission.progress}%`, background: `linear-gradient(90deg, ${mission.color}aa, ${mission.color})`, boxShadow: mission.active ? `0 0 6px ${mission.color}80` : 'none' }}
                  />
                </div>
                <div className={styles.missionFooter}>
                  <span style={{ color: mission.color }}>{mission.progress}%</span>
                  <span>{mission.active ? 'ACTIVE' : 'LOCKED'}</span>
                </div>
              </div>
            ))}
          </div>

          <div className={styles.sectionTag} style={{ color }}>{`// Roster - ${onlineCount} online`}</div>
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
                  <RankSigil rank={member.rank} size={28} animated={false} />
                  <div className={styles.memberInfo}>
                    <div className={styles.memberNameRow}>
                      <span className={styles.memberName}>{member.name}</span>
                      {member.isCurrentUser && <span className={styles.youBadge} style={{ color, borderColor: color }}>YOU</span>}
                      <span
                        className={styles.statusDot}
                        style={{
                          background: member.status === 'online' ? '#00ff88' : 'var(--color-text-muted)',
                          boxShadow: member.status === 'online' ? '0 0 6px #00ff88' : 'none',
                        }}
                      />
                    </div>
                    <div className={styles.memberRole}>{member.role.toUpperCase()}</div>
                  </div>
                  <div className={styles.memberContribution}>
                    <div className={styles.memberXp} style={{ color: memberColor }}>{member.contribution.toLocaleString()}</div>
                    <div className={styles.memberXpLabel}>CLAN XP</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.actions}>
            <button className={styles.chatButton} style={{ background: `linear-gradient(135deg, ${color}cc, ${color}77)`, boxShadow: `0 0 18px ${color}40` }} type="button">
              CLAN CHAT
            </button>
            <button
              className={styles.warButton}
              style={{ borderColor: `${color}50`, color }}
              onClick={() => navigate(`/social/clan/${clan.id}/wars`)}
              type="button"
            >
              WAR ROOM
            </button>
          </div>

          <div className={styles.bottomSpacer} />
        </div>
      </div>
    </AppShell>
  );
}
