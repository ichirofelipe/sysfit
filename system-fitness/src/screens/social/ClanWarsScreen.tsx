import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import styles from './Social.module.css';

interface Match {
  id: string;
  starts_at: string;
  ends_at: string;
  home_score: number;
  away_score: number;
  home: { name: string };
  away: { name: string };
}

export function ClanWarsScreen() {
  const { id = '1' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const progression = readProgression();
  const rank = progression.rank as Rank;
  const color = getRankTheme(rank).c;
  const unlocked = ['B', 'A', 'S', 'SS', 'SSS', 'Monarch'].includes(rank);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!unlocked || !/^[a-zA-Z0-9_-]+$/.test(id)) return;
    let active = true;
    async function load() {
      const { data, error } = await getSupabaseBrowserClient().from('clan_wars')
        .select('id,starts_at,ends_at,home_score,away_score,home:clans!home_id(name),away:clans!away_id(name)')
        .or(`home_id.eq.${id},away_id.eq.${id}`).order('starts_at', { ascending: false })
        .limit(10).returns<Match[]>();
      if (!active) return;
      setNow(Date.now());
      setMatches(data ?? []);
      setFailed(!!error);
    }
    void load();
    const timer = setInterval(load, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [id, unlocked]);

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate(`/social/clan/${id}`)}>Clan profile</button>
          <p className={styles.sysTag}>Clan wars</p>
          <h1 className={styles.title}>Weekly war room</h1>

          {!unlocked ? (
            <div className={styles.card}>
              <p className={styles.cardTag}>Locked</p>
              <p style={{ color: '#7ec8e8', fontSize: 14 }}>Clan Wars unlock at Rank B</p>
            </div>
          ) : !matches || failed || !matches.length ? (
            <div className={styles.card}>
              <p className={styles.cardTag}>{failed ? 'Unable to load matches' : matches ? 'No scheduled matches' : 'Loading matches…'}</p>
              <button className={styles.cta} onClick={() => navigate('/social/my-clan')}>View weekly clan goal</button>
            </div>
          ) : matches.map(match => {
            const upcoming = now < Date.parse(match.starts_at);
            const ended = now >= Date.parse(match.ends_at);
            return <div className={styles.card} key={match.id}>
              <p className={styles.cardTag}>{upcoming ? 'Scheduled' : ended ? 'Final score' : 'In progress'}</p>
              <h2 style={{ color, fontSize: 16 }}>{match.home.name} vs {match.away.name}</h2>
              <p style={{ fontSize: 24 }}>{match.home_score} – {match.away_score}</p>
              <p>{upcoming ? 'Starts' : ended ? 'Ended' : 'Ends'} {new Date(upcoming ? match.starts_at : match.ends_at).toLocaleString()}</p>
              {!upcoming && !ended && <p>Rank B+ hunters earn 1 point for a full workout or 2 with six or more main sets. Only your best workout each day counts (UTC+8).</p>}
            </div>;
          })}
        </div>
      </div>
    </AppShell>
  );
}
