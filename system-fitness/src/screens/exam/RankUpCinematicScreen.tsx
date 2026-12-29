import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Rank } from '../../domain/types';
import { HighTierStatsPanel, OrnateCard, RankUpCinematic, StatBar } from '../../components';
import { RANK_CINEMATIC_CONFIGS } from '../../lib/rankUpConfig';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import type { SessionReceipt } from '../../services/supabaseSessionCompletion';
import styles from './RankUpCinematicScreen.module.css';

const RANK_UNLOCKS: Record<Rank, string[]> = {
  E: ['First mission board active', 'System observes your training'],
  D: ['Clan browser and joining access', 'Async clan chat enabled', 'Rank-up share card', 'Skill Slot 2 unlocked'],
  C: ['Skill Slot 3 unlocked', 'Weight tracking begins (logged per set)', 'Clan weekly goals active', 'Skill evolution path enabled'],
  B: ['Skill Slot 4 unlocked', 'Emote unlock', 'Title modifiers available', 'Clan wars access'],
  A: ['Skill Slot 5 unlocked', 'Clan creation (premium)', 'Mentor badge on profile', 'Global activity feed Layer 1'],
  S: ['All hidden skills now discoverable', 'Monarch Pass full benefits active', 'Hall of fame eligibility', 'Sovereign title earned'],
  SS: ['Stat cap lifted beyond 100', 'Gold Trust Badge required', 'Skill Slot 6 unlocked', 'Deep classification tier reached'],
  SSS: ['Dominant stat reads ???', 'Skill Slot 7 unlocked', 'National Elite status', 'Deep violet sigil active'],
  Monarch: ['All stats read ???', 'Unlimited skill slots', 'Monarch Pass full benefits', 'Hidden rank achieved'],
};

interface LocationState {
  targetRank?: Rank;
  receipt?: SessionReceipt;
  completionRate?: number;
  blocksDone?: number;
  totalBlocks?: number;
  sqs?: number;
}

export function RankUpCinematicScreen() {
  const location = useLocation();
  const navigate = useNavigate();
  const [elapsedMs, setElapsedMs] = useState(0);
  const [breakingStat, setBreakingStat] = useState(97);
  const state = (location.state ?? {}) as LocationState;
  const progression = readProgression();
  const targetRank = state.receipt?.examPassed && state.targetRank === progression.rank ? state.targetRank : undefined;
  const config = targetRank ? RANK_CINEMATIC_CONFIGS[targetRank] : undefined;
  const accentColor = targetRank ? getRankTheme(targetRank).c : getRankTheme('E').c;
  const unlocks = targetRank ? RANK_UNLOCKS[targetRank] ?? [] : [];


  useEffect(() => {
    if (!targetRank || !config) {
      navigate('/home', { replace: true });
    }
  }, [config, navigate, targetRank]);

  useEffect(() => {
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (targetRank !== 'SS') return;
    const values = [97, 98, 99, 100, 101, 102, 103];
    const timers = values.map((value, index) =>
      window.setTimeout(() => setBreakingStat(value), 2000 + index * 180),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [targetRank]);

  if (!targetRank || !config) return null;

  return (
    <RankUpCinematic
      rankKey={targetRank}
      fromRank={config.fromRank}
      title={config.title}
      subtitle={config.subtitle}
      accentColor={accentColor}
      bgColor={config.bgColor}
    >
      {config.statsMode === 'standard' && (
        <>
          <OrnateCard accent={accentColor} style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: 9,
                color: accentColor,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                marginBottom: 10,
                fontFamily: 'var(--font-mono)',
              }}
            >
              Rank {targetRank} stats confirmed
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {Object.entries(progression.stats).map(([label, value]) => (
                <StatBar
                  key={label}
                  label={label}
                  value={value as number}
                  color={accentColor}
                  num={value.toString()}
                />
              ))}
            </div>
          </OrnateCard>

          <div
            style={{
              fontSize: 10,
              color: 'color-mix(in srgb, var(--accent-color) 50%, transparent)',
              textAlign: 'center',
              lineHeight: 1.7,
              marginBottom: 16,
              fontStyle: 'italic',
            }}
          >
            {config.loreQuote}
          </div>
        </>
      )}

      {config.statsMode === 'high-tier' && (
        <>
          {targetRank === 'SS' && elapsedMs >= 2000 && (
            <OrnateCard accent={accentColor} style={{ marginBottom: 12 }}>
              <div style={{ display: 'grid', gap: 6, textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 8,
                    letterSpacing: '0.18em',
                    textTransform: 'uppercase',
                    fontFamily: 'var(--font-mono)',
                    color: '#ff6b8a',
                  }}
                >
                  // Classification failed
                </div>
                <div
                  style={{
                    fontSize: 38,
                    fontWeight: 700,
                    lineHeight: 1,
                    fontFamily: 'var(--font-num)',
                    color: accentColor,
                    textShadow: `0 0 16px ${accentColor}`,
                  }}
                >
                  STR {breakingStat}
                </div>
                <div
                  style={{
                    fontSize: 8,
                    letterSpacing: '0.16em',
                    textTransform: 'uppercase',
                    fontFamily: 'var(--font-mono)',
                    color: '#9aa7ff',
                  }}
                >
                  Limit breached · over-cap metrics detected
                </div>
              </div>
            </OrnateCard>
          )}

          <HighTierStatsPanel
            accent={accentColor}
            mode={targetRank === 'Monarch' ? 'Monarch' : targetRank === 'SS' ? 'SS' : 'S'}
            title={
              targetRank === 'S'
                ? 'S-class stats'
                : targetRank === 'SS'
                  ? 'Over-cap stats'
                  : 'All stats — maximum'
            }
            rows={config.stats}
            footerLabel={config.footerLabel}
            footerValue={config.footerValue}
            style={{ marginBottom: 16, maxWidth: 320 }}
          />

          {targetRank === 'SS' && (
            <div
              style={{
                fontSize: 9,
                color: '#4040a0',
                textAlign: 'center',
                lineHeight: 1.7,
                margin: '0 auto 18px',
                maxWidth: 260,
                fontStyle: 'italic',
              }}
            >
              {config.loreQuote}
            </div>
          )}
        </>
      )}

      {unlocks.length > 0 && (
        <OrnateCard accent={accentColor} style={{ marginBottom: 16, maxWidth: 320 }}>
          <div
            style={{
              fontSize: 8,
              color: accentColor,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              marginBottom: 8,
              fontFamily: 'var(--font-mono)',
            }}
          >
            // Unlocked at Rank {targetRank}
          </div>
          {unlocks.map((unlock, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'baseline',
                marginBottom: 4,
              }}
            >
              <span style={{ color: accentColor, fontSize: 10, fontWeight: 700 }}>+</span>
              <span
                style={{
                  fontSize: 10,
                  color: 'var(--color-text-secondary)',
                  lineHeight: 1.4,
                }}
              >
                {unlock}
              </span>
            </div>
          ))}
        </OrnateCard>
      )}

      <button
        className={styles.acceptBtn}
        style={{
          borderColor: `color-mix(in srgb, ${accentColor} 38%, transparent)`,
          color: accentColor,
        }}
        onClick={() => navigate('/home', { replace: true })}
      >
        Continue · +{state.receipt?.awardedXp} XP · +{state.receipt?.awardedCoins} Gold
      </button>
    </RankUpCinematic>
  );
}
