import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CornerBrackets, ScanLines } from '../../components';
import { services } from '../../services';
import type { ClanProfile, ClanRankTier } from '../../domain/types';
import styles from './Social.module.css';

const CLAN_RANK_COLORS: Record<ClanRankTier, string> = {
  Patrol: '#8B5E3C',
  Squad: '#7F8C8D',
  Company: '#ffc040',
  Battalion: '#3a9aff',
  Legion: '#ff3a5c',
};

const CLAN_RANK_META: Record<ClanRankTier, { pointsRequired: number; memberCap: number; nextThreshold: number | null }> = {
  Patrol: { pointsRequired: 0, memberCap: 5, nextThreshold: 500 },
  Squad: { pointsRequired: 500, memberCap: 8, nextThreshold: 1500 },
  Company: { pointsRequired: 1500, memberCap: 12, nextThreshold: 3500 },
  Battalion: { pointsRequired: 3500, memberCap: 16, nextThreshold: 7000 },
  Legion: { pointsRequired: 7000, memberCap: 20, nextThreshold: null },
};

export function ClanRankScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [clan, setClan] = useState<ClanProfile | null>(null);

  useEffect(() => {
    if (id) services.social.getClanProfile(id).then(setClan);
  }, [id]);

  if (!clan || !clan.clanRank) return null;

  const cr = clan.clanRank;
  const color = CLAN_RANK_COLORS[cr.tier] ?? '#00b8ff';
  const meta = CLAN_RANK_META[cr.tier];
  const pct = meta.nextThreshold ? (cr.xp / cr.xpToNext) * 100 : 100;

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color={color} />
      <div className={styles.content}>
        <button className={styles.backLink} onClick={() => navigate(`/social/clan/${id}`)}>
          {'<-'} Back
        </button>

        <p className={styles.sysTag} style={{ color }}>// CLAN RANK</p>

        <div className={styles.cardAccent} style={{ borderColor: `${color}40` }}>
          <p style={{ fontSize: 24, fontWeight: 600, color, textAlign: 'center', marginBottom: 4 }}>
            {cr.tier}
          </p>
          <p style={{ fontSize: 10, color: '#0d2a46', textAlign: 'center', marginBottom: 16 }}>
            {clan.name} - Clan Rank
          </p>

          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${pct}%`, background: color }}>
              <div className={styles.shimmer} />
            </div>
          </div>
          <div className={styles.progressMeta}>
            <span>{cr.xp} / {cr.xpToNext} points</span>
            <span>{Math.round(pct)}%</span>
          </div>
        </div>

        <div className={styles.card}>
          <p className={styles.cardTag}>Tier requirements</p>
          <p style={{ fontSize: 12, color: '#7ec8e8', marginBottom: 4 }}>
            Points required: {meta.pointsRequired}
          </p>
          <p style={{ fontSize: 12, color: '#7ec8e8' }}>
            Member cap: {meta.memberCap}
          </p>
        </div>

        <div className={styles.card}>
          <p className={styles.cardTag}>Active perks</p>
          {cr.perks.map((perk, i) => (
            <p key={i} style={{ fontSize: 12, color: '#7ec8e8', marginBottom: 4 }}>
              - {perk}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
