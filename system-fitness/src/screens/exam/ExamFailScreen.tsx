import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { Rank } from '../../domain/types';
import { CornerBrackets } from '../../components';
import styles from './ExamFailScreen.module.css';

const COOLDOWN_SECONDS = 7 * 24 * 60 * 60; // 7 days in seconds

interface LocationState {
  completionRate?: number;
  blocksDone?: number;
  totalBlocks?: number;
  targetRank?: Rank;
  sqs?: number;
  minSqs?: number;
  minCompletionRate?: number;
}

export function ExamFailScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState) ?? {};
  const [remaining, setRemaining] = useState(COOLDOWN_SECONDS);

  useEffect(() => {
    const id = setInterval(() => setRemaining(r => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, []);

  const days = Math.floor(remaining / 86400);
  const hrs = Math.floor((remaining % 86400) / 3600);
  const mins = Math.floor((remaining % 3600) / 60);
  const secs = remaining % 60;
  const cooldownStr = `${days}d ${String(hrs).padStart(2,'0')}h ${String(mins).padStart(2,'0')}m ${String(secs).padStart(2,'0')}s`;

  const blocksDone = state.blocksDone ?? 0;
  const totalBlocks = state.totalBlocks ?? 1;
  const sqs = state.sqs ?? 0;
  const minSqs = state.minSqs ?? 55;
  const minCR = state.minCompletionRate ?? 0.7;
  const targetRank = state.targetRank ?? 'D';
  const completionPct = Math.round((blocksDone / totalBlocks) * 100);
  const blocksNeeded = Math.ceil(totalBlocks * minCR) - blocksDone;
  const sqsNeeded = Math.max(0, minSqs - sqs);

  const ANALYSIS = [
    { label: 'Blocks completed', value: `${blocksDone} / ${totalBlocks}`, pass: blocksDone >= Math.ceil(totalBlocks * minCR) },
    { label: 'SQS score', value: `${sqs} (need ${minSqs}+)`, pass: sqs >= minSqs },
    { label: 'Completion rate', value: `${completionPct}% (need ${Math.round(minCR * 100)}%+)`, pass: completionPct >= Math.round(minCR * 100) },
    { label: 'Next attempt', value: '7 days cooldown', pass: false },
  ];

  const trainingProtocol = blocksNeeded > 0
    ? [`Complete at least ${Math.ceil(totalBlocks * minCR)} of ${totalBlocks} blocks per session`, `Maintain difficulty at "Just right" — current SQS was ${sqs}`, 'Check rest compliance — late pausing reduces SQS']
    : [`Improve session quality — SQS ${sqs} vs target ${minSqs}`, 'Rate difficulty accurately — too many "too easy" or "too hard" affects SQS', 'Reduce pause time between sets'];

  return (
    <div className={styles.screen}>
      <div className={styles.scanLines} />
      <CornerBrackets color="#ff7a20" />

      <div className={styles.topBar}>
        <span className={styles.sysTag}>// RANK {targetRank} EXAM · FAILED</span>
      </div>

      {/* Hex with X */}
      <div className={styles.hexSection}>
        <div className={styles.hexRing}>
          <svg className={styles.hexSvg} viewBox="0 0 120 110" fill="none">
            <polygon
              points="60,4 108,30 108,80 60,106 12,80 12,30"
              stroke="#ff7a20"
              strokeWidth="1"
              fill="rgba(216,90,48,0.05)"
            />
            <line x1="44" y1="44" x2="76" y2="66" stroke="#ff7a20" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="76" y1="44" x2="44" y2="66" stroke="#ff7a20" strokeWidth="1.5" strokeOpacity="0.5" />
          </svg>
          <span className={styles.xMark}>×</span>
        </div>
        <h1 className={styles.failTitle}>Examination Failed</h1>
        <p className={styles.failSub}>
          {sqsNeeded > 0 ? `SQS ${sqs} — need ${minSqs}` : `Completion rate too low`}
        </p>
      </div>

      {/* Analysis table */}
      <div className={styles.card}>
        <p className={styles.cardLabel}>// Failure analysis</p>
        {ANALYSIS.map((a, i) => (
          <div key={i} className={styles.analysisRow}>
            <span className={styles.analysisKey}>{a.label}</span>
            <span className={styles.analysisVal} style={{ color: a.pass ? '#00ff88' : '#ff7a20' }}>{a.value}</span>
          </div>
        ))}
      </div>

      {/* Cooldown countdown */}
      <div className={styles.cooldownCard}>
        <p className={styles.cooldownLabel}>// Cooldown period</p>
        <p className={styles.cooldownTimer}>{cooldownStr}</p>
      </div>

      {/* Assigned training */}
      <div className={styles.card}>
        <p className={styles.cardLabel}>// Assigned training protocol</p>
        {trainingProtocol.map((t, i) => (
          <div key={i} className={styles.trainingRow}>
            <span className={styles.trainingNum}>{i + 1}</span>
            <span className={styles.trainingText}>{t}</span>
          </div>
        ))}
      </div>

      <div className={styles.controls}>
        <button className={styles.protocolBtn} onClick={() => navigate('/missions')}>
          View training protocol
        </button>
        <button className={styles.homeBtn} onClick={() => navigate('/home')}>
          Back to home
        </button>
      </div>
    </div>
  );
}
