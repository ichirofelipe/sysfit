import { crest } from '../../lib/hunterArt';
import { useId } from 'react';
import type { Rank } from '../../domain/types';
import styles from './RankSigil.module.css';

const colors: Record<Rank,string> = {
  E:'#a7b9d3', D:'#50e4bb', C:'#50cfff', B:'#b49aff', A:'#ffc449', S:'#ff697f',
  SS:'#ff9947', SSS:'#ffda79', Monarch:'#db87ff',
};

interface RankSigilProps {
  rank: Rank;
  size?: number;
  animated?: boolean;
}

export function RankSigil({ rank, size = 58, animated = true }: RankSigilProps) {
  const id = useId();
  const label = rank === 'Monarch' ? 'M' : rank;
  const small = size < 48;
  if(size>=56)return <svg role="img" aria-label={'Rank '+rank+' badge'} width={size} height={size} viewBox="0 0 100 100"
    color={colors[rank]} className={styles.sigil}>
    <image href={crest(rank)} width="100" height="100" className={animated?styles.aura:undefined}/>
    <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fill="white"
      fontFamily="var(--font-num)" fontWeight="800" fontSize={label.length===3?20:label.length===2?25:36}>{label}</text>
  </svg>;
  return <svg role="img" aria-label={'Rank ' + rank + ' badge'} viewBox="0 0 64 68"
    className={styles.sigil} width={size} height={size} color={colors[rank]}>
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2=".25" y2="1">
        <stop stopColor="white"/>
        <stop offset=".38" stopColor="currentColor"/>
        <stop offset=".72" stopColor="currentColor" stopOpacity=".66"/>
        <stop offset="1" stopColor="white"/>
      </linearGradient>
    </defs>
    <path d="M32 2 60 18V50L32 66 4 50V18Z" fill="#061329" stroke={'url(#'+id+')'} strokeWidth={small?4:2.5}/>
    <path d="M32 5 57 20V48L32 63 7 48V20Z" fill="currentColor" opacity=".14"/>
    <path d="M7 20 32 5 57 20 32 13Z M7 48 32 63 57 48 32 55Z" fill="currentColor" opacity=".7"/>
    {!small && <path d="M32 11 53 23V45L32 57 11 45V23Z" fill="none" stroke="currentColor" opacity=".7"/>}
    <text x="32" y="35" textAnchor="middle" dominantBaseline="central" fontFamily="var(--font-num)"
      fontWeight="700" fontSize={label.length===3?22:label.length===2?30:small?42:36} fill="#f6fcff">{label}</text>
    {animated && <path className={styles.shine} d="M5 28V18L15 12M49 56 59 50V40" stroke="white" strokeWidth="3" fill="none"/>}
  </svg>;
}
