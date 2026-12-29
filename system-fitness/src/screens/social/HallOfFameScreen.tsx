import { getRankTheme } from '../../lib/rankColors';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import { useEffect, useState } from 'react';
import { AppShell, RankSigil } from '../../components';
import { readProgression } from '../../services/sessionPersistence';
import type { Rank } from '../../domain/types';
import { useNavigate } from 'react-router-dom';
import styles from './Social.module.css';

type TabKey = 'rank' | 'streak' | 'sqs';

type Entry = {
  id: string;
  name: string;
  rank: Rank;
  level: number;
  streak_days: number;
  average_sqs: number | null;
  rank_place: number;
  streak_place: number;
  sqs_place: number | null;
};

const placeColumn = {rank:'rank_place',streak:'streak_place',sqs:'sqs_place'} as const;

async function loadLeaders(tab: TabKey) {
  const place=placeColumn[tab];
  const {data,error}=await getSupabaseBrowserClient().from('hall_of_fame')
    .select('id,name,rank,level,streak_days,average_sqs,rank_place,streak_place,sqs_place')
    .lte(place,20).order(place).limit(20).returns<Entry[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export function HallOfFameScreen() {
  const navigate = useNavigate();
  const progression = readProgression();
  const rank = progression.rank as Rank;
  const unlocked = ['S', 'SS', 'SSS', 'Monarch'].includes(rank);
  const [tab, setTab] = useState<TabKey>('rank');
  const userId = useAuthStore(state => state.currentUser?.id);
  const [result, setResult] = useState<{ tab: TabKey; entries: Entry[]; failed?: boolean }>();
  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    void loadLeaders(tab).then(
      entries => { if (active) setResult({ tab, entries }); },
      () => { if (active) setResult({ tab, entries: [], failed: true }); },
    );
    return () => { active = false; };
  }, [tab, unlocked, userId]);

  const entries = result?.tab === tab ? result.entries : [];
  const placement = entries.find(entry => entry.id === userId)?.[placeColumn[tab]];

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <div className={styles.row} style={{ marginBottom: 12 }}>
            <button className={styles.backLink} onClick={() => navigate('/social/feed')}>Feed</button>
          </div>
          <p className={styles.sysTag}>Hall of fame</p>
          <h1 className={styles.title}>The upper ledger</h1>
          <button className={styles.backLink} onClick={()=>navigate('/arena?mode=championship&history=1')}>Championship Hall of Fame →</button>
          <button className={styles.backLink} onClick={()=>navigate('/arena?mode=season')}>Season Pass standings →</button>

          {!unlocked ? (
            <div className={styles.card}>
              <p className={styles.cardTag}>Locked</p>
              <p style={{ color: '#7ec8e8', fontSize: 14 }}>Unlocks at Rank S</p>
            </div>
          ) : (
            <>
              <div className={styles.row} style={{ gap: 8, marginBottom: 12 }}>
                {([
                  ['rank', 'Rank Leaders'],
                  ['streak', 'Current Streaks'],
                  ['sqs', 'Average SQS'],
                ] as Array<[TabKey, string]>).map(([key, label]) => (
                  <button
                    key={key}
                    className={styles.backLink}
                    style={tab === key ? { color: '#7ec8e8' } : undefined}
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className={styles.clanList}>
                {!entries.length && <p role="status">{result?.tab !== tab ? 'Loading…' : result.failed ? 'Could not load standings.' : 'No shared scores yet.'}</p>}
                {entries.map(entry => (
                  <div key={entry.id} className={styles.card}>
                    <div className={styles.row} style={{ alignItems: 'center', gap: 10 }}>
                      <span style={{ width: 24, color: ['#ffc040','#A8A9AD','#CD7F32'][(entry[placeColumn[tab]]??0)-1]??'#a9bedc' }}>
                        #{entry[placeColumn[tab]]}
                      </span>
                      <RankSigil rank={entry.rank} size={28} animated={false} />
                      <div style={{ flex: 1 }}>
                        <p style={{ color: '#F5F3FF', fontSize: 13 }}>{entry.name}</p>
                        <p style={{ color: '#6d6897', fontSize: 13 }}>Rank {entry.rank}</p>
                      </div>
                      <span style={{ color: getRankTheme(entry.rank).c, fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {tab === 'rank' ? `Lv. ${entry.level}` : tab === 'streak' ? `${entry.streak_days} days` : entry.average_sqs}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.card} style={{ position: 'sticky', bottom: 84 }}>
                <p className={styles.cardTag}>{placement ? `Your standing · #${placement}` : 'Top 20'}</p>
                <p style={{ color: '#7ec8e8', fontSize: 12 }}>Only Rank S and higher hunters who share their game stats appear here. Hidden entries keep their places.</p>
                <button className={styles.backLink} onClick={() => navigate('/settings')}>Privacy settings</button>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
