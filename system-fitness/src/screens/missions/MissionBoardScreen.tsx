import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav } from '../../components';
import type { FatigueSnapshot, MissionSummary } from '../../domain/types';
import { getNextManualExamTarget } from '../../lib/formulas';
import { getRankTheme } from '../../lib/rankColors';
import { services } from '../../services';
import { readPendingCalibration, readProgression } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import { useOnboardingStore } from '../../stores/useOnboardingStore';
import styles from './MissionBoardScreen.module.css';

type Tab = 'all' | 'weekly' | 'daily' | 'exam';

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'daily', label: 'Daily' },
  { id: 'exam', label: 'Exam' },
];

const TYPE_LABEL: Record<string, string> = {
  daily: 'Daily - Side quest',
  weekly: 'Weekly - Main quest',
};

const TYPE_COLOR: Record<string, string> = {
  daily: '#00ff88',
  weekly: '#00b8ff',
};

const FATIGUE_STATE_COLORS: Record<string, string> = {
  fresh: '#00ff88',
  active: '#ffc040',
  strained: '#ff7a20',
  overloaded: '#ff3a5c',
};

const EXAM_CARD = {
  id: '__exam__',
  title: 'Elite promotion exam',
  type: 'exam',
  progress: 0,
  xpReward: 0,
  coinReward: 75,
};

const GENERAL_TRAINING_CARD = {
  id: '__general_training__',
  title: 'General Training',
  type: 'general',
  progress: 0,
  xpReward: 0,
  coinReward: 0,
};

const CALIBRATION_CARD = {
  id: '__calibration__',
  title: 'Stat Calibration',
  type: 'calibration' as const,
  progress: 0,
  xpReward: 50,
  coinReward: 25,
};

export function MissionBoardScreen() {
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.currentUser?.id ?? 'guest');
  const prescription = useOnboardingStore((state) => state.prescription);

  const [missions, setMissions] = useState<MissionSummary[]>([]);
  const [fatigue, setFatigue] = useState<FatigueSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('all');

  const progression = readProgression();
  const pendingCalibration = readPendingCalibration();
  const currentRank = progression.rank;
  const currentTheme = getRankTheme(currentRank);
  const examTarget = getNextManualExamTarget(currentRank);
  const examTargetLabel = examTarget ?? 'next';
  const prescribedSession = prescription?.primary ?? null;
  const fatigueState = fatigue ? fatigue.state.charAt(0).toUpperCase() + fatigue.state.slice(1) : 'Fresh';
  const fatigueColor = fatigue ? FATIGUE_STATE_COLORS[fatigue.state] ?? '#00ff88' : '#00ff88';

  useEffect(() => {
    Promise.all([
      services.missions.getActiveMissions(userId),
      services.progression.getFatigueSnapshot(userId),
    ]).then(([nextMissions, nextFatigue]) => {
      setMissions(nextMissions);
      setFatigue(nextFatigue);
      setLoading(false);
    });
  }, [userId]);

  const weeklyMissions = missions.filter((mission) => mission.type === 'weekly');
  const weeklyPct = weeklyMissions.length
    ? Math.round((weeklyMissions.reduce((sum, mission) => sum + mission.progress, 0) / weeklyMissions.length) * 100)
    : 0;

  const list =
    pendingCalibration
      ? [CALIBRATION_CARD]
      : tab === 'all'
        ? [GENERAL_TRAINING_CARD, ...missions, EXAM_CARD]
        : tab === 'exam'
          ? [EXAM_CARD]
          : missions.filter((mission) => mission.type === tab);

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen}>
        <div className={styles.header}>
          <p className={styles.sysTag}>// Mission board</p>
          <h1 className={styles.heading}>Active missions</h1>
          <p className={styles.sub}>Rank {currentRank} - {currentTheme.label}</p>
        </div>

        {!pendingCalibration && prescribedSession && (
          <div className={styles.prescribedCard}>
            <p className={styles.prescribedTag}>// Next session - prescribed</p>
            <div className={styles.prescribedBody}>
              <div
                className={styles.prescribedFatigueChip}
                style={{
                  color: fatigueColor,
                  borderColor: `${fatigueColor}40`,
                  background: `${fatigueColor}10`,
                }}
              >
                {fatigueState}
              </div>
              <p className={styles.prescribedTitle}>{prescribedSession.label}</p>
              <p className={styles.prescribedMeta}>
                Est. {prescribedSession.estimatedMinutes}min - {prescribedSession.blocks.length} blocks
              </p>
              <button
                className={styles.prescribedStart}
                onClick={() => navigate('/session/daily-prescribed-session', { state: { template: prescribedSession } })}
              >
                Start session →
              </button>
            </div>
          </div>
        )}

        {!pendingCalibration && (
          <div className={styles.weeklyBar}>
            <div className={styles.weeklyTop}>
              <span className={styles.weeklyLabel}>Weekly progress</span>
              <span className={styles.weeklyPct}>{weeklyPct}%</span>
            </div>
            <div className={styles.weeklyTrack}>
              <div className={styles.weeklyFill} style={{ width: `${weeklyPct}%` }}>
                <div className={styles.weeklyShimmer} />
              </div>
            </div>
            <span className={styles.weeklyComplete}>Complete</span>
          </div>
        )}

        {!pendingCalibration && (
          <div className={styles.tabs}>
            {TABS.map((entry) => (
              <button
                key={entry.id}
                className={`${styles.tab} ${tab === entry.id ? styles.active : ''}`}
                onClick={() => setTab(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className={styles.loadingBlock}>Loading missions...</div>
        ) : list.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyText}>No {tab === 'all' ? '' : `${tab} `}missions active.</p>
          </div>
        ) : (
          <div className={styles.cardList}>
            {list.map((mission) => {
              if (mission.id === '__general_training__') {
                return (
                  <div
                    key={mission.id}
                    className={styles.mcard}
                    onClick={() => navigate('/session/focus', {
                      state: { missionId: 'general-training', archetype: undefined, loadoutItemIds: [] },
                    })}
                    style={{ cursor: 'pointer', borderStyle: 'dashed' }}
                  >
                    <div className={styles.stripe} style={{ background: currentTheme.c, opacity: 0.4 }} />
                    <div className={styles.mbody}>
                      <p className={styles.mcTag} style={{ color: currentTheme.c }}>
                        Free session — no mission required
                      </p>
                      <p className={styles.mcName}>General Training</p>
                      <p className={styles.mcDesc}>
                        Choose your session type and focus area. No mission progress tracked.
                      </p>
                      <div className={styles.mcFoot}>
                        <div className={styles.pills} />
                        <span className={styles.progNum} style={{ color: currentTheme.c }}>Start →</span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (mission.id === '__calibration__') {
                return (
                  <div
                    key={mission.id}
                    className={`${styles.mcard} ${styles.mcardCalibration}`}
                    onClick={() => navigate('/recalibration', { state: { context: 'rank-up' } })}
                  >
                    <div className={styles.stripe} style={{ background: currentTheme.c }} />
                    <div className={styles.mbody}>
                      <p className={styles.mcTag} style={{ color: currentTheme.c }}>
                        Required — Rank promotion follow-up
                      </p>
                      <p className={styles.mcName}>Stat Calibration</p>
                      <p className={styles.mcDesc}>
                        Calibrate your base stats after rank promotion before regular missions unlock.
                      </p>
                      <div className={styles.mcFoot}>
                        <div className={styles.pills}>
                          <span className={`${styles.rp} ${styles.rpXp}`}>+{mission.xpReward} XP</span>
                          <span className={`${styles.rp} ${styles.rpCoin}`}>+{mission.coinReward} coins</span>
                        </div>
                        <span className={styles.calibrationLink} style={{ color: currentTheme.c }}>Start →</span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (mission.type === 'exam') {
                const examTitle = examTarget
                  ? `${currentRank} → ${examTarget} Ascension Exam`
                  : 'Elite promotion exam';
                const examDesc = examTarget
                  ? `12-block trial · time-locked · no retries for 7 days`
                  : 'No higher rank exam available. Monarch rank is the terminal state.';

                return (
                  <div key="exam" className={styles.examOuter} onClick={() => navigate('/exam/intro')}>
                    <div className={styles.examSweepBorder} />
                    <div className={styles.examInner}>
                      {/* Corner danger tag */}
                      <div className={styles.examCornerTag}>
                        <span className={styles.examDot} />
                        <span>⚠ EXAM</span>
                      </div>

                      {/* Header row */}
                      <div className={styles.examHeader}>
                        <div className={styles.examHexIcon}>!</div>
                        <div className={styles.examHeaderLabel}>RANK ASCENSION EXAM</div>
                      </div>

                      {/* Title */}
                      <div className={styles.examTitle}>{examTitle}</div>
                      <div className={styles.examSub}>{examDesc}</div>

                      {/* Tags */}
                      <div className={styles.examTags}>
                        {['HIGH RISK', 'TIMED', 'EXAM'].map((tag) => (
                          <span key={tag} className={styles.examTag}>{tag}</span>
                        ))}
                      </div>

                      {/* Footer */}
                      <div className={styles.examFooter}>
                        <div>
                          <div className={styles.examRewardLabel}>REWARD</div>
                          <div className={styles.examRewardValue}>
                            +2,400 XP · Rank {examTargetLabel}
                          </div>
                        </div>
                        <div className={styles.examEnterBtn}>ENTER EXAM</div>
                      </div>
                    </div>
                  </div>
                );
              }

              const color = TYPE_COLOR[mission.type] ?? '#00b8ff';
              const pct = Math.round(mission.progress * 100);
              const done = pct >= 100;
              const cardMod = mission.type === 'weekly' ? styles.mcardMain : styles.mcardSide;

              return (
                <div
                  key={mission.id}
                  className={`${styles.mcard} ${cardMod} ${done ? styles.mcardDone : ''}`}
                  onClick={() => !done && navigate(`/missions/${mission.id}`)}
                >
                  <div className={styles.stripe} style={{ background: done ? '#091828' : color }} />
                  <div className={styles.mbody}>
                    <p className={styles.mcTag} style={{ color: done ? 'var(--color-text-muted)' : color }}>
                      {TYPE_LABEL[mission.type] ?? mission.type}
                    </p>
                    <p className={`${styles.mcName} ${done ? styles.mcNameDone : ''}`}>{mission.title}</p>
                    {!done && (
                      <div className={styles.progBar}>
                        <div className={styles.progFill} style={{ width: `${pct}%`, background: color }} />
                      </div>
                    )}
                    <div className={styles.mcFoot}>
                      <div className={styles.pills}>
                        <span className={`${styles.rp} ${mission.type === 'weekly' ? styles.rpXp : styles.rpSt}`}>
                          +{mission.xpReward} XP
                        </span>
                        <span className={`${styles.rp} ${styles.rpCoin}`}>
                          +{mission.coinReward} coins
                        </span>
                      </div>
                      <span className={styles.progNum} style={{ color: done ? 'var(--color-text-muted)' : color }}>
                        {done ? 'Done' : `${pct}%`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
