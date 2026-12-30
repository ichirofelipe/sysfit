import {useId} from 'react';

// Keep the same silhouettes on the board and in the smaller answer slots.
export function RuneGlyph({value}:{value:number}){
  const id=useId();
  const jewel='url(#'+id+')';
  return <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id} x1="0.18" y1="0" x2="0.82" y2="1">
        <stop stopColor="#fff"/>
        <stop offset=".28" stopColor="var(--light)"/>
        <stop offset=".65" stopColor="var(--ink)"/>
        <stop offset="1" stopColor="var(--deep)"/>
      </linearGradient>
    </defs>
    {value===0 && <g strokeLinejoin="round">
      <path fill={jewel} stroke="var(--light)" strokeWidth="1.7" d="M49 4C62 19 73 30 65 52C73 48 79 40 77 31C102 65 78 92 52 96C22 95 4 66 22 38C21 51 27 54 32 57C21 32 49 26 49 4Z"/>
      <path fill="var(--deep)" d="M50 11C52 34 31 38 39 59L29 65C35 40 47 30 50 11M84 50C83 69 65 77 66 91C80 83 88 65 84 50"/>
      <path fill="var(--light)" d="M48 32C51 51 26 61 28 75C30 87 43 94 51 94C71 92 79 72 72 56C70 64 65 67 61 68C65 53 58 42 48 32"/>
      <path fill="#fff4c2" d="M51 53C50 65 36 70 39 82C41 89 47 94 51 94C65 87 61 75 51 53"/>
      <path fill="var(--ink)" d="M28 17L31 27L25 35L23 24ZM70 6L75 17L70 25L68 14Z"/>
    </g>}
    {value===1 && <g>
      {[0,60,120,180,240,300].map(angle=><g key={angle} transform={'rotate('+angle+' 50 50)'}>
        <path d="M50 3L56 15L53 26L66 17L63 27L54 34L50 49L46 34L37 27L34 17L47 26L44 15Z" fill={jewel} stroke="var(--light)" strokeWidth="1.2"/>
        <path fill="#fff" d="M50 4L50 40L47 29L45 15Z"/>
        <path fill="var(--deep)" d="M50 40L52 31L65 19L63 26Z"/>
      </g>)}
      <path fill="var(--deep)" stroke="#deffff" strokeWidth="2" d="M50 32L65 41V59L50 68L35 59V41Z"/>
      <path fill="#fff" d="M50 36L54 46L62 50L54 54L50 64L46 54L38 50L46 46Z"/>
    </g>}
    {value===2 && <g strokeLinejoin="round">
      <path fill="var(--ink)" d="M31 19L10 48L20 45L14 62L30 37L21 39ZM82 43L92 38L84 58L92 56L66 85L78 62L70 65Z"/>
      <path fill={jewel} stroke="var(--light)" strokeWidth="2.2" d="M54 7L82 5L55 40L80 36L26 96L42 56L20 59Z"/>
      <path fill="var(--deep)" d="M82 5L55 40L80 36L48 48L44 44ZM26 96L52 49L42 56Z"/>
      <path fill="#fff9cb" d="M54 8L81 5L60 13L32 49L76 37L42 56L21 58Z"/>
      <path fill="var(--light)" d="M65 47L27 94L52 52Z"/>
    </g>}
    {value===3 && <g strokeLinejoin="round">
      <path fill={jewel} stroke="var(--light)" strokeWidth="1.8" d="M61 8C23 26 43 79 91 60C77 102 13 100 9 51C8 25 34 3 61 8Z"/>
      <path fill="var(--deep)" d="M51 11C13 30 22 68 54 78C70 81 84 68 90 61C43 82 19 35 51 11Z"/>
      <path fill="var(--light)" d="M12 54C14 41 20 32 28 26C21 41 18 67 47 84C28 82 16 71 12 54Z"/>
      <path fill="#fffcff" d="M41 11C16 23 12 47 13 58L10 48Q12 22 41 11Z"/>
      <path fill={jewel} stroke="#ffedff" strokeWidth="1.5" d="M65 16L70 32L85 37L70 42L65 57L60 42L45 37L60 32Z"/>
      <path fill="white" d="M65 25L67 35L77 37L67 39L65 49L63 39L54 37L63 35ZM86 9L88 16L94 18L88 20L86 27L84 20L78 18L84 16Z"/>
    </g>}
  </svg>;
}
