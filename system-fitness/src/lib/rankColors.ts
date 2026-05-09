export type RankKey = 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' | 'Monarch';

export interface RankTheme {
  c: string;
  bg: string;
  glow: string;
  border: string;
  label: string;
}

export const RANK_THEMES: Record<string, RankTheme> = {
  E:       { c: '#6a7aaa', bg: '#04060e', glow: 'rgba(106,122,170,0.12)', border: '#10182a', label: 'Unranked'        },
  D:       { c: '#3a9aff', bg: '#04091c', glow: 'rgba(58,154,255,0.14)',  border: '#081838', label: 'Bronze Hunter'   },
  C:       { c: '#00ff88', bg: '#030e08', glow: 'rgba(0,255,136,0.12)',   border: '#062018', label: 'Silver Hunter'   },
  B:       { c: '#00e8d0', bg: '#030e0c', glow: 'rgba(0,232,208,0.12)',   border: '#061c18', label: 'Gold Hunter'     },
  A:       { c: '#ffc040', bg: '#0c0a02', glow: 'rgba(255,192,64,0.12)',  border: '#241c04', label: 'Diamond Hunter'  },
  S:       { c: '#ff3a5c', bg: '#0e0204', glow: 'rgba(255,58,92,0.16)',   border: '#280608', label: 'Apex Sovereign'  },
  SS:      { c: '#c8d0ff', bg: '#06060e', glow: 'rgba(200,208,255,0.10)', border: '#14162a', label: 'Transcendent'    },
  SSS:     { c: '#c8d0ff', bg: '#06060e', glow: 'rgba(200,208,255,0.10)', border: '#14162a', label: 'National Elite'  },
  Monarch: { c: '#b060ff', bg: '#060210', glow: 'rgba(176,96,255,0.18)',  border: '#160830', label: 'Void Monarch'    },
};

export function getRankTheme(rank: string): RankTheme {
  return RANK_THEMES[rank] ?? RANK_THEMES['E'];
}
