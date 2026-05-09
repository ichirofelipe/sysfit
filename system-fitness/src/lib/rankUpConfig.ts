import type { Rank } from '../domain/types';

export interface RankCinematicConfig {
  rankKey: Rank;
  fromRank: Rank;
  title: string;
  subtitle: string;
  bgColor: string;
  loreQuote: string;
  buttonLabel: string;
  statsMode: 'standard' | 'high-tier';
  stats: Array<{ label: string; value: number | string; width?: number }>;
  footerLabel?: string;
  footerValue?: string;
}

export const RANK_CINEMATIC_CONFIGS: Record<Rank, RankCinematicConfig> = {
  E: {
    rankKey: 'E',
    fromRank: 'E',
    title: 'Unranked Hunter',
    subtitle: 'Baseline classification',
    bgColor: '#020509',
    loreQuote: '"The system has not yet begun to classify you."',
    buttonLabel: 'Continue',
    statsMode: 'standard',
    stats: [
      { label: 'Strength', value: 12 },
      { label: 'Speed', value: 8 },
      { label: 'Stamina', value: 15 },
    ],
  },
  D: {
    rankKey: 'D',
    fromRank: 'E',
    title: 'Initiate',
    subtitle: 'First recognition · The system has noticed you',
    bgColor: '#020d0a',
    loreQuote: '"Rank D. The first step beyond baseline. Do not stop here."',
    buttonLabel: 'Accept rank',
    statsMode: 'standard',
    stats: [
      { label: 'Strength', value: 52 },
      { label: 'Speed', value: 48 },
      { label: 'Stamina', value: 55 },
    ],
  },
  C: {
    rankKey: 'C',
    fromRank: 'D',
    title: 'Hunter',
    subtitle: 'Consistent operator · Pattern recognised',
    bgColor: '#03040f',
    loreQuote: '"Rank C. You are consistent. The system is beginning to trust you."',
    buttonLabel: 'Accept rank',
    statsMode: 'standard',
    stats: [
      { label: 'Strength', value: 66 },
      { label: 'Speed', value: 62 },
      { label: 'Stamina', value: 70 },
    ],
  },
  B: {
    rankKey: 'B',
    fromRank: 'C',
    title: 'Elite Hunter',
    subtitle: 'Elite performance tier · Uncommon output',
    bgColor: '#060309',
    loreQuote: '"Rank B. Elite tier. You are operating above the majority."',
    buttonLabel: 'Accept rank',
    statsMode: 'standard',
    stats: [
      { label: 'Strength', value: 78 },
      { label: 'Speed', value: 75 },
      { label: 'Stamina', value: 82 },
    ],
  },
  A: {
    rankKey: 'A',
    fromRank: 'B',
    title: 'Apex Hunter',
    subtitle: 'Exceptional output · Near the top of the classification',
    bgColor: '#0a0800',
    loreQuote: '"Rank A. Apex classification. One tier remains."',
    buttonLabel: 'Accept rank',
    statsMode: 'standard',
    stats: [
      { label: 'Strength', value: 88 },
      { label: 'Speed', value: 86 },
      { label: 'Stamina', value: 91 },
    ],
  },
  S: {
    rankKey: 'S',
    fromRank: 'A',
    title: 'Apex Sovereign',
    subtitle: 'System peak classification · Maximum output achieved',
    bgColor: '#0a0106',
    loreQuote: '"Rank S. The system has classified you at its peak. Beyond this — only legend."',
    buttonLabel: 'Accept rank',
    statsMode: 'high-tier',
    stats: [
      { label: 'Strength', value: 99 },
      { label: 'Speed', value: 96 },
      { label: 'Stamina', value: 100 },
    ],
    footerLabel: 'Recovery',
    footerValue: 'HIDDEN',
  },
  SS: {
    rankKey: 'SS',
    fromRank: 'S',
    title: 'National Level',
    subtitle: 'Beyond classification · Stats exceed standard limits',
    bgColor: '#05050d',
    loreQuote: '"The system has no further classification for you. Proceed as you see fit."',
    buttonLabel: 'Acknowledge',
    statsMode: 'high-tier',
    stats: [
      { label: 'Strength', value: 103 },
      { label: 'Speed', value: 101 },
      { label: 'Stamina', value: 105 },
    ],
    footerLabel: 'Recovery',
    footerValue: 'UNBOUND',
  },
  SSS: {
    rankKey: 'SSS',
    fromRank: 'SS',
    title: 'National Elite',
    subtitle: 'The system no longer applies',
    bgColor: '#080102',
    loreQuote: '"You have exceeded every parameter the system was designed to measure. There is no further record to break."',
    buttonLabel: 'Continue beyond classification',
    statsMode: 'high-tier',
    stats: [
      { label: 'Strength', value: '∞', width: 100 },
      { label: 'Speed', value: '∞', width: 100 },
      { label: 'Stamina', value: '∞', width: 100 },
      { label: 'Recovery', value: '∞', width: 100 },
    ],
    footerLabel: 'Recovery',
    footerValue: 'UNBOUND',
  },
  Monarch: {
    rankKey: 'Monarch',
    fromRank: 'SSS',
    title: 'Monarch',
    subtitle: 'The system no longer applies',
    bgColor: '#080102',
    loreQuote: '"You have exceeded every parameter the system was designed to measure. There is no further record to break."',
    buttonLabel: 'Continue beyond classification',
    statsMode: 'high-tier',
    stats: [
      { label: 'Strength', value: '∞', width: 100 },
      { label: 'Speed', value: '∞', width: 100 },
      { label: 'Stamina', value: '∞', width: 100 },
      { label: 'Recovery', value: '∞', width: 100 },
    ],
    footerLabel: 'Recovery',
    footerValue: 'UNBOUND',
  },
};
