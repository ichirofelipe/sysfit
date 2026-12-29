import { useNavigate, useLocation } from 'react-router-dom';

import type { ClanRankTier } from '../../domain/types';

const CLAN_RANK_COLORS: Record<ClanRankTier, string> = {
  Patrol: '#8B5E3C',
  Squad: '#7F8C8D',
  Company: '#ffc040',
  Battalion: '#3a9aff',
  Legion: '#ff3a5c',
};

interface LocationState {
  clanName: string;
  newTier: ClanRankTier;
  clanId: string;
}

export function ClanRankUpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as Partial<LocationState>;
  const tier = state.newTier ?? 'Squad';
  const clanName = state.clanName ?? 'Your Clan';
  const clanId = state.clanId ?? '1';
  const color = CLAN_RANK_COLORS[tier] ?? '#00b8ff';

  return (
    <div style={{
      minHeight: '100dvh',
      background: 'var(--panel)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      position: 'relative',
    }}>


      <p style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--color-text-2)', letterSpacing: '0.1em', marginBottom: 8 }}>
        CLAN RANK UP
      </p>
      <p style={{ fontFamily: 'var(--font-mono)', fontSize: 28, fontWeight: 600, color, marginBottom: 4 }}>
        {tier}
      </p>
      <p style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: '#7ec8e8', marginBottom: 32 }}>
        {clanName} has ranked up
      </p>

      <button
        onClick={() => navigate(`/social/clan/${clanId}/rank`, { replace: true })}
        style={{
          padding: '10px 28px',
          background: 'none',
          border: `1px solid ${color}60`,
          borderRadius: 11,
          color,
          fontFamily: 'var(--font-mono)',
          fontSize: 13,
          cursor: 'pointer',
        }}
      >
        Acknowledged {'->'}
      </button>
    </div>
  );
}
