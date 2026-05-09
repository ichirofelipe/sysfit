import { useNavigate } from 'react-router-dom';
import { generateRankExamTemplate, computeSocialUnlocks, getNextManualExamTarget } from '../../lib/formulas';
import {
  readProgression,
  readTrustBadge,
  trustBadgeMeetsRequirement,
  requiredTrustForRankGate,
} from '../../services/sessionPersistence';
import { getEquipmentRequirementLabel, meetsRankEquipmentRequirement } from '../../lib/equipmentCatalog';
import type { Rank, RankExamTemplate, TrustBadgeTier } from '../../domain/types';
import { CornerBrackets, RankSigil } from '../../components';
import styles from './RankExamIntroScreen.module.css';

const RANK_TITLES: Record<Rank, string> = {
  E: 'Unranked Hunter',
  D: 'Initiate',
  C: 'Hunter',
  B: 'Elite Hunter',
  A: 'Apex Hunter',
  S: 'Apex Sovereign',
  SS: 'National Level',
  SSS: 'National Elite',
  Monarch: 'Monarch',
};

const RANK_EXAM_NOTES: Partial<Record<Rank, string>> = {
  SS: 'Beyond-classification exam requires full sensor stack and Gold Trust Badge.',
  SSS: 'National Elite exam requires sustained Gold Trust and complete performance history.',
  Monarch: 'Monarch conditions cannot be triggered manually. The system will notify you when conditions are met.',
};

const TRUST_LABELS: Record<TrustBadgeTier, string> = {
  none: 'Unverified',
  bronze: 'Tracked Hunter',
  silver: 'Verified Hunter',
  gold: 'Elite Verified',
};

const TRUST_COLORS: Record<TrustBadgeTier, string> = {
  none: '#0d2a46',
  bronze: '#CD7F32',
  silver: '#A8A9AD',
  gold: '#ffc040',
};

const TRUST_IMPROVE_HINT: Record<TrustBadgeTier, string> = {
  none: 'Enable motion sensors or GPS to earn Bronze',
  bronze: 'Enable both motion sensors AND GPS to earn Silver',
  silver: 'Connect a smartwatch to earn Gold',
  gold: 'Gold - max verification tier',
};

export function RankExamIntroScreen() {
  const navigate = useNavigate();
  const prog = readProgression();
  const trustBadge = readTrustBadge();

  const currentRank = prog.rank as Rank;
  const target = getNextManualExamTarget(currentRank);
  const isMonarchLocked = currentRank === 'SSS' && target === null;
  const targetNote = isMonarchLocked ? RANK_EXAM_NOTES.Monarch : target ? RANK_EXAM_NOTES[target] ?? null : null;
  const ownedEquipmentItems = prog.ownedEquipmentItemIds ?? ['bodyweight'];
  const examTemplate: RankExamTemplate | null = target ? generateRankExamTemplate(target, ownedEquipmentItems) : null;
  const socialUnlocks = computeSocialUnlocks(currentRank);

  const requiredTrust = target ? requiredTrustForRankGate(target) : isMonarchLocked ? 'gold' : 'none';
  const trustBadgeMet = target
    ? trustBadgeMeetsRequirement(trustBadge.tier, requiredTrust)
    : isMonarchLocked
      ? trustBadge.tier === 'gold'
      : true;
  const hasRequiredEquipment = target
    ? meetsRankEquipmentRequirement(target, ownedEquipmentItems)
    : true;

  const requirements = target
    ? [
        {
          label: `Current rank: ${RANK_TITLES[currentRank] ?? currentRank}`,
          done: true,
        },
        {
          label: `Equipment: ${examTemplate!.requiredEquipment.length === 0 ? 'Bodyweight (no equipment needed)' : getEquipmentRequirementLabel(target)}`,
          done: hasRequiredEquipment || examTemplate!.requiredEquipment.length === 0,
        },
        {
          label: `Pass ${Math.round(examTemplate!.passConditions.minBlockCompletionRate * 100)}% of blocks (SQS >= ${examTemplate!.passConditions.minSQS})`,
          done: false,
        },
        ...(requiredTrust !== 'none'
          ? [{
              label: `Trust Badge: ${TRUST_LABELS[requiredTrust]} (${requiredTrust}) required`,
              done: trustBadgeMet,
            }]
          : []),
      ]
    : isMonarchLocked
      ? [
          {
            label: `Current rank: ${RANK_TITLES[currentRank] ?? currentRank}`,
            done: true,
          },
          {
            label: 'Hold SSS rank for 6 consecutive months without a streak break',
            done: false,
          },
          {
            label: 'Maintain Gold Trust Badge for the full SSS tenure',
            done: trustBadgeMet,
          },
          {
            label: 'Await a direct system notification',
            done: false,
          },
        ]
      : [
          {
            label: `Current rank: ${RANK_TITLES[currentRank] ?? currentRank}`,
            done: true,
          },
          {
            label: 'No higher manual rank exam is available.',
            done: true,
          },
        ];

  // Which rank badge to feature: the exam target, or Monarch when SSS-locked, or current rank
  const displayRank: Rank = target ?? (isMonarchLocked ? 'Monarch' : currentRank);

  const canBegin = Boolean(target) && hasRequiredEquipment && trustBadgeMet;
  const gateMessage = isMonarchLocked
    ? RANK_EXAM_NOTES.Monarch
    : !target
      ? 'No higher manual rank exam is available.'
    : !hasRequiredEquipment
    ? examTemplate!.equipmentGateMessage
    : !trustBadgeMet
      ? 'Your data verification level is insufficient to advance. Enable additional tracking to unlock this exam.'
      : null;

  return (
    <div className={styles.screen}>
      <div className={styles.scanLines} />
      <CornerBrackets color="#ff7a20" />

      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate('/missions')}>Back</button>
        <span className={styles.sysTag}>
          {target
            ? `// RANK EXAM - TIER ${target}`
            : isMonarchLocked
              ? '// HIDDEN RANK CONDITIONS'
              : '// RANK EXAM - COMPLETE'}
        </span>
      </div>

      <div className={styles.hexSection}>
        <div style={{ marginBottom: 16 }}>
          <RankSigil rank={displayRank} size={120} animated />
        </div>
        <h1 className={styles.examTitle}>
          {target ? `Rank ${target} Examination` : isMonarchLocked ? 'Monarch conditions sealed' : 'No exam available'}
        </h1>
        <p className={styles.examSub}>
          {target && examTemplate
            ? `${RANK_TITLES[target]} - ${examTemplate.blocks.length} blocks - ${examTemplate.passConditions.minSQS}+ SQS required`
            : isMonarchLocked
              ? 'Maintain SSS tenure, preserve Gold Trust, and wait for a direct system trigger.'
              : 'You have reached the highest manual exam tier available right now.'}
        </p>
      </div>

      {targetNote && (
        <div className={styles.gateMessage}>
          <p className={styles.gateMsgText}>{targetNote}</p>
        </div>
      )}

      <div className={styles.reqCard} style={{ marginBottom: 8 }}>
        <p className={styles.reqLabel}>// Trust Badge</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div>
            <p style={{ fontSize: 12, color: TRUST_COLORS[trustBadge.tier], fontWeight: 500 }}>
              {TRUST_LABELS[trustBadge.tier]}
            </p>
            <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', marginTop: 2 }}>
              {trustBadge.motionSensorsEnabled ? 'Motion ON' : 'Motion OFF'} |{' '}
              {trustBadge.gpsEnabled ? 'GPS ON' : 'GPS OFF'} |{' '}
              {trustBadge.smartwatchConnected ? 'Watch ON' : 'Watch OFF'}
            </p>
          </div>
          <span
            style={{
              fontSize: 10,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.06em',
              padding: '4px 8px',
              borderRadius: 3,
              background: `${TRUST_COLORS[trustBadge.tier]}15`,
              border: `0.5px solid ${TRUST_COLORS[trustBadge.tier]}40`,
              color: TRUST_COLORS[trustBadge.tier],
            }}
          >
            {trustBadge.tier.toUpperCase()}
          </span>
        </div>
        {requiredTrust !== 'none' && (
          <div
            style={{
              padding: '6px 10px',
              background: '#020509',
              border: `0.5px solid ${trustBadgeMet ? '#00ff8830' : '#ff7a2030'}`,
              borderRadius: 3,
            }}
          >
            <p
              style={{
                fontSize: 9,
                color: trustBadgeMet ? '#00ff88' : '#ff7a20',
                fontFamily: 'var(--font-mono)',
                letterSpacing: '0.08em',
                marginBottom: 2,
              }}
            >
              {trustBadgeMet ? 'REQUIREMENT MET' : 'REQUIREMENT NOT MET'}
            </p>
            <p style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>
              {trustBadgeMet
                ? `${TRUST_LABELS[requiredTrust]} verified - exam unlocked`
                : TRUST_IMPROVE_HINT[trustBadge.tier]}
            </p>
            {!trustBadgeMet && (
              <button
                onClick={() => navigate('/trust-badge')}
                style={{
                  marginTop: 8,
                  background: 'none',
                  border: '0.5px solid #ff7a2050',
                  borderRadius: 3,
                  padding: '4px 10px',
                  color: '#ff7a20',
                  fontSize: 9,
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '0.1em',
                  cursor: 'pointer',
                  textTransform: 'uppercase',
                }}
              >
                Enable sensors -&gt;
              </button>
            )}
          </div>
        )}
      </div>

      {gateMessage && (
        <div className={styles.gateMessage}>
          <p className={styles.gateMsgText}>{gateMessage}</p>
        </div>
      )}

      <div className={styles.reqCard}>
        <p className={styles.reqLabel}>// Requirements</p>
        {requirements.map((requirement, index) => (
          <div key={index} className={styles.reqRow}>
            <span className={`${styles.reqCheck} ${requirement.done ? styles.reqDone : ''}`}>
              {requirement.done ? 'OK' : '--'}
            </span>
            <span className={`${styles.reqText} ${requirement.done ? '' : styles.reqPending}`}>
              {requirement.label}
            </span>
          </div>
        ))}
        <p className={styles.failNote}>
          Failing 3 times will lock this exam for 7 days.
        </p>
      </div>

      {target && socialUnlocks.requiredRankForNext === target && socialUnlocks.nextUnlockLabel && (
        <div className={styles.unlockPreview}>
          <p className={styles.unlockPreviewLabel}>// Rank {target} unlocks</p>
          <p className={styles.unlockPreviewText}>{socialUnlocks.nextUnlockLabel}</p>
        </div>
      )}

      {examTemplate && (
        <div className={styles.reqCard}>
          <p className={styles.reqLabel}>// Exam blocks ({examTemplate.blocks.length} total)</p>
          {examTemplate.blocks.map((block, index) => (
            <div key={index} className={styles.reqRow}>
              <span className={styles.reqCheck} style={{ color: '#00b8ff' }}>{index + 1}</span>
              <span className={styles.reqText}>
                {block.exerciseName} - {block.sets} x {block.reps}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className={styles.btnStack}>
        {examTemplate && (
          <button
            className={styles.beginBtn}
            onClick={() => navigate('/exam/active', { state: { examTemplate } })}
            disabled={!canBegin}
            style={!canBegin ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
          >
            <span className={styles.btnShimmer} />
            Begin Exam
          </button>
        )}
        <button className={styles.notReadyBtn} onClick={() => navigate(-1)}>
          {examTemplate ? 'Not ready' : 'Return to missions'}
        </button>
      </div>
    </div>
  );
}
