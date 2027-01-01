import {ClanOffice} from './ClanOffice';
import {useAuthStore} from '../../stores/useAuthStore';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell, HunterIdentityBadge, OrnateCard } from '../../components';
import { computeSocialUnlocks } from '../../lib/formulas';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readProgression } from '../../services/sessionPersistence';
import type { ClanProfile } from '../../domain/types';
import styles from './Social.module.css';

export function ClanProfileScreen() {
  const {id}=useParams();
  return <ProfileView key={id}/>;
}

function ProfileView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const me=useAuthStore(s=>s.currentUser?.id);
  const [clan, setClan] = useState<ClanProfile | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  const [failure,setFailure]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(() => {
    let live=true;
    if(id)services.social.getClanProfile(id).then(value=>{
      if(live)setClan(value);
    },()=>{if(live)setFailure(true);});
    return ()=>{live=false;};
  }, [id,retry]);
  if (failure || !id) return <section role="alert">This profile is unavailable or private.
    <button onClick={()=>{setFailure(false);setRetry(n=>n+1);}}>Retry</button>
    <button onClick={()=>navigate(-1)}>Back</button></section>;
  if (!clan) return <p role="status">Loading profile…</p>;


  const weeklySessionsTotal = clan.weeklyGoal.current;
  const goalPct = Math.min((weeklySessionsTotal / clan.weeklyGoal.target) * 100, 100);
  const progression = readProgression();
  const socialUnlocks = computeSocialUnlocks(progression.rank);
  const canAccessClanWars = socialUnlocks.canAccessLeaderboard;
  const color = getRankTheme(progression.rank).c;
  const clanId = clan.id;

  async function handleJoinClan() {
    if (joining) return;
    setJoining(true);
    setJoinError('');
    try {
      await services.social.joinClan(clanId);
      navigate('/social/my-clan');
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to join clan.');
      setJoining(false);
    }
  }

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate('/social/clans')}>{'<-'} Clans</button>
          <p className={styles.sysTag} style={{ color }}>Social - clan profile</p>

          <OrnateCard accent={color}>
            <div className={styles.cardAccent} style={{ background: 'transparent', border: 'none', marginBottom: 0 }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, background: color, opacity: 0.5 }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <div className={styles.clanAvatar} style={{ width: 52, height: 52, border: `1px solid ${color}`, background: 'var(--color-bg1)', color: color, fontSize: 20 }}>
                  <img width="46" src={'/arena/icon-'+(clan.emblem??4)+'.webp'} alt={clan.tag}/>
                </div>
                <div>
                  <p style={{ fontSize: 17, fontWeight: 500, color: '#7ec8e8' }}>{clan.name}</p>
                  <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 2 }}>Founded {clan.foundedDate} - {clan.focus}</p>
                  <p style={{ fontSize: 13, color, marginTop: 2 }}>{clan.leaderId?'President · '+clan.leader.name+' · '+clan.leader.rank:'Community clan'}</p>
                </div>
              </div>
              <div className={styles.statsGrid3}>
                <div className={styles.statBox}><p className={styles.statBoxValue} style={{ color: '#7ec8e8' }}>{clan.memberCount}</p><p className={styles.statBoxLabel}>Members</p></div>
                <div className={styles.statBox}><p className={styles.statBoxValue} style={{ color: '#7ec8e8' }}>{clan.avgRank}</p><p className={styles.statBoxLabel}>Avg rank</p></div>
                <div className={styles.statBox}><p className={styles.statBoxValue} style={{ color: '#7ec8e8' }}>{clan.weekRank}</p><p className={styles.statBoxLabel}>Week rank</p></div>
              </div>
            </div>
          </OrnateCard>

          <div style={{ fontSize: 13, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, margin: '14px 0 8px' }}>
            <span style={{ opacity: 0.5 }}>■</span> Weekly clan goal
          </div>
          <OrnateCard accent={color}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', marginBottom: 0 }}>
              <p style={{ fontSize: 12, color: '#7ec8e8', marginBottom: 6 }}>{clan.weeklyGoal.label}</p>
              <div className={styles.progressTrack}>
                <div className={styles.progressFill} style={{ width: `${goalPct}%` }}>
                  <div className={styles.shimmer} />
                </div>
              </div>
              <div className={styles.progressMeta}>
                <span>{weeklySessionsTotal} / {clan.weeklyGoal.target} sessions</span>
                <span>{Math.round(goalPct)}%</span>
              </div>
            </div>
          </OrnateCard>

          <div style={{ fontSize: 13, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.16em', color, display: 'flex', alignItems: 'center', gap: 6, margin: '14px 0 8px' }}>
            <span style={{ opacity: 0.5 }}>■</span> Top members this week
          </div>
          <OrnateCard accent={color}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', marginBottom: 0 }}>
              {clan.topMembers.map((m, i) => {
                const memberColor = getRankTheme(m.rank).c;
                return (
                  <div key={i} className={styles.row}>
                    <div className={styles.memberRow}>
                      <span className={styles.memberRank} style={{ color: i === 0 ? '#ffc040' : '#7ec8e8' }}>{i + 1}</span>
                      <HunterIdentityBadge
                        rank={m.rank}
                        avatarUrl={m.avatarUrl}
                        displayMode={m.displayMode}
                        size={24}
                        animated={false}
                        alt={`${m.name} avatar`}
                      />
                      <span className={styles.memberName}>{m.name}{m.isVicePresident?' · VP':''}</span>
                      <span className={styles.memberBadge} style={{ background: `${memberColor}18`, border: `0.5px solid ${memberColor}`, color: memberColor }}>
                        {m.rank}
                      </span>
                    </div>
                    <span className={styles.memberScore} style={{ color: memberColor }}>{m.sessions} sessions</span>
                  </div>
                );
              })}
            </div>
          </OrnateCard>

          {clan.clanRank && (
            <OrnateCard accent={color} style={{ marginTop: 14 }}>
              <div className={styles.card} style={{ background: 'transparent', border: 'none', marginBottom: 0 }}>
                <p className={styles.cardTag}>Clan rank</p>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 16, fontWeight: 600, color: '#7ec8e8' }}>{clan.clanRank.tier}</span>
                  <button className={styles.backLink} onClick={() => navigate(`/social/clan/${id}/rank`)} style={{ fontSize: 13 }}>
                    View details -&gt;
                  </button>
                </div>
              </div>
            </OrnateCard>
          )}

          <OrnateCard accent={color} style={{ marginTop: 14 }}>
            <div className={styles.card} style={{ background: 'transparent', border: 'none', marginBottom: 0 }}>
              <p className={styles.cardTag}>Clan wars</p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <p style={{ fontSize: 13, color: '#7ec8e8', marginBottom: 4 }}>Weekly clan conflict board</p>
                  <p style={{ fontSize: 13, color: '#6d6897', lineHeight: 1.5 }}>
                    {canAccessClanWars ? 'Session contribution decides the weekly result.' : 'Locked until Rank B.'}
                  </p>
                </div>
                <button
                  className={styles.backLink}
                  onClick={() => canAccessClanWars && navigate(`/social/clan/${id}/wars`)}
                  style={{
                    fontSize: 13,
                    color: canAccessClanWars ? '#7ec8e8' : '#4a466d',
                    cursor: canAccessClanWars ? 'pointer' : 'default',
                  }}
                >
                  {canAccessClanWars ? 'Open -&gt;' : 'Locked at Rank B'}
                </button>
              </div>
            </div>
          </OrnateCard>

          {joinError && (
            <div style={{ color: '#ff3a5c', fontSize: 13, fontFamily: 'var(--font-mono)', marginTop: 12 }}>
              {joinError}
            </div>
          )}

          {clan.membership==='invite-only'||clan.topMembers.some(m=>m.userId===me)?<ClanOffice clan={clan} publicView/>:
          <button className={styles.cta} onClick={handleJoinClan} disabled={joining}>
            {joining ? 'Joining...' : 'Join clan'}
            <div className={styles.shimmer} />
          </button>}
        </div>
      </div>
    </AppShell>
  );
}
