import {useId} from 'react';

// A side elevation shows distance from the phone. For a floor exercise
// filmed broadside, look down on the mat so the long edge is unambiguous.
function Athlete({side}:{side:boolean}){
  return side?<g transform="translate(260 8)" strokeLinejoin="round">
    <path fill="#699bda" d="M-5 15L-6 21L-17 25L-21 45L-24 57L-21 62L-18 60L-17 54L-11 39L-7 33H7L12 40L17 54L18 60L22 62L24 57L21 45L17 25L6 21L5 14Z"/>
    <path fill="#cbeaff" d="M-15 25Q-20 27-19 39L-23 54L-20 53L-15 41L-12 28M15 25Q20 27 19 39L23 54L20 53L15 41L12 28"/>
    <path fill="#225bd0" d="M-8 19L-3 23H3L8 19L15 23L12 34L9 46L11 56H-11L-9 46L-12 34L-15 23Z"/>
    <path fill="#50ceff" d="M-8 19L-13 23L-10 34L0 32L10 34L13 23L8 19L5 24H-5Z"/>
    <path fill="#124496" d="M-10 36L0 39L10 36L8 44L2 51L-9 47L0 46Z"/>
    <path fill="#b8e6ff" d="M-8 9Q-8 0 0 0T8 9L6 16L2 20H-2L-6 16Z"/>
    <path fill="#336499" d="M0 10L6 8L5 16L1 19H-2L1 15Z"/>
    <path fill="#0b203e" stroke="#64d9ff" strokeWidth=".7" d="M-7 13L-10 5L-7 6L-6 1L-4 3L0-1L7 1L9 6L7 13L4 7L0 10L-4 8Z"/>
    <path fill="#19376c" stroke="#528ace" d="M-11 52L-15 75L-16 85L-16 105H-10L-6 85L0 63L6 85L10 105H16L16 85L15 75L11 52Z"/>
    <path fill="#538ad2" d="M-11 53L-15 76L-7 73L-4 59L-11 63ZM11 53L15 76L7 73L4 59L11 63ZM-16 85L-12 81L-15 102ZM16 85L12 81L15 102Z"/>
    <path fill="#bce9ff" d="M-16 103L-23 110V112H-9V104ZM16 103L23 110V112H9V104Z"/>
  </g>:<g transform="translate(260 8)" strokeLinejoin="round">
    <path fill="#387ab4" d="M-5 25Q-15 27-13 40L-17 58L-13 61L-10 56L-4 38Z"/>
    <path fill="#1a3967" stroke="#3c79bd" d="M-8 52L-11 79L-12 104H-6L-1 84L6 55Z"/>
    <path fill="#79adda" d="M-12 102L-16 106L-22 108L-21 111H-6V103Z"/>
    <path fill="#3365a7" stroke="#619fe9" d="M-6 52L-3 72L1 80Q-1 88 4 105H11L13 85L11 72Q17 61 12 51Z"/>
    <path fill="#142c54" d="M-6 55L5 58L3 67L9 64L8 73L11 80L3 78L10 84L7 101H4L1 83L-3 70Z"/>
    <path fill="#d1edff" d="M4 103L-1 107L-9 109L-10 112H11L10 104Z"/>
    <path fill="#3986d7" d="M4 103L-1 107L6 110L11 109L10 104Z"/>
    <path fill="#9dd6ff" d="M-12 5L3 3L4 16L9 22L-5 29L-6 19H-11L-12 14H-15L-12 10Z"/>
    <path fill="#426ea5" d="M-6 17L0 12L4 16L6 22L-4 25Z"/>
    <path fill="#0b203e" stroke="#6ec5ff" strokeWidth=".8" d="M-14 9L-17 6L-13 6L-11 1L-8 3L-5-1L4 0L9 5L7 5L8 10L4 17L0 14L-1 10L-4 12L-6 7Z"/>
    <path fill="#1962de" stroke="#5bc5ff" d="M-5 23L5 18Q16 22 13 35L11 47L14 55L-8 54L-10 43L-14 37L-11 30Z"/>
    <path fill="#65deff" d="M5 18L-5 23L-12 31L-13 36L-7 35L-1 26L10 24Z"/>
    <path fill="#123e93" d="M-13 36L-5 38L4 33L-6 47L-2 47L-7 52L12 51L11 39Z"/>
    <path fill="#b9e4ff" d="M3 26Q12 21 12 32L10 42L6 55L5 63L1 66L-1 63L1 55L3 41L1 33Z"/>
    <path fill="#689edf" d="M11 29L10 42L6 55L3 54L7 42L4 42L8 37Z"/>
    <path fill="none" stroke="#6edcff" d="M5 18Q16 22 13 34L11 47L14 55L12 68M11 72L13 85L11 105"/>
  </g>;
}

function FloorPose({low}:{low:boolean}){
  return <g strokeLinejoin="round">
    <path fill="#132b55" stroke="#356ba8" d="M97 123L117 104H339L320 123Z"/>
    <path stroke="#5598cd" d="M98 125H320L338 107" fill="none"/>
    <path fill="#487bab" d={low?'M161 83L166 111H122L126 107L153 105L149 87Z':'M158 59L156 108L143 112H162L169 60Z'}/>
    <path fill="#96c9e9" d="M305 99L320 94L324 97L321 114H307L310 108Z"/>
    <path fill="#153362" stroke="#568bc7" d={low?'M223 90L314 102L308 113L249 109L217 105Z':'M224 71L312 103L308 111L258 101L219 91Z'}/>
    <g transform={low?'translate(0 29) skewY(-3)':'translate(0 0)'}>
      <path fill="#386ab0" stroke="#69b8f2" d={low?'M211 77Q224 70 241 74L271 84L307 95L301 102L259 95L229 91L211 94Z':'M211 76Q224 68 239 76L271 91L307 105L301 112L259 103L229 92L211 93Z'}/>
      <path fill="#122d5d" d={low?'M214 85L232 87L229 83L260 91L267 90L301 99L301 102L230 91L214 93Z':'M214 85L232 87L229 82L261 98L267 97L301 109L301 112L228 92L214 93Z'}/>
      <path fill="#a4d8ff" d="M135 49L151 42L162 47L156 63L147 58L144 63L141 62L137 58L133 58L133 54Z"/>
      <path fill="#4c83c8" d="M149 44L161 47L154 59L145 57L151 55Z"/>
      <path fill="#0c1b3a" stroke="#71cfff" d="M129 52L127 44L131 43L130 39L136 39L136 35Q149 31 154 40L153 46L146 47L144 52L140 48L136 53L135 50Z"/>
      <path fill="#1968ea" stroke="#60d3ff" d="M155 46Q169 35 189 51L213 70L225 73L214 95L190 85L164 79Q143 69 155 46Z"/>
      <path fill="#4cd7ff" d="M155 46Q169 35 189 51L211 70L191 59L173 52L160 57L153 56Z"/>
      <path fill="#143f98" d="M157 59L175 61L197 75L212 80L206 86L217 82L214 94L189 84L165 79Z"/>
      <path fill="#a6dafe" d="M163 56Q170 44 180 56L177 67L174 81L166 87L161 82Z"/>
      <path fill="#5187c9" d="M178 55L175 68L167 73L172 73L165 85L174 81L180 59Z"/>
    </g>
    <path fill="#aedffd" d={low?'M162 100Q160 108 168 108L173 103L173 115L158 118H119L114 115L122 111L157 109Z':'M161 80L173 80L170 98L166 112L166 118H140L142 115L158 111Z'}/>
    <path fill="#4982c1" d={low?'M127 115L164 111L172 107L172 115L158 118H128Z':'M165 90L173 81L166 112L166 118L152 118L162 114Z'}/>
    <path fill="#caedff" d="M303 104L314 99L316 103L313 119H297V116L304 113L300 110Z"/>
    <path fill="#3475c5" d="M305 105L313 102L311 116H302L306 113Z"/>
  </g>;
}

function Mat({low}:{low:boolean}){
  return <g transform="translate(49 -2) skewX(-17)" strokeLinejoin="round">
    <rect x="23" y="14" width="268" height="74" rx="7" fill="#092141" stroke="#3875b6"/>
    <rect x="27" y="18" width="260" height="66" rx="5" fill="#112f59" stroke="#215291"/>
    <path d="M34 51H280" strokeDasharray="3 4" stroke="#4586bf"/>
    {[-1,1].map(sign=><g key={sign} transform={'translate(0 51) scale(1 '+sign+')'}>
      <path fill="#b5e3ff" d="M254 12L262 20L268 19L264 6L255 5Z"/>
      <path fill="#3667ae" stroke="#71b8ff" d="M154 2L204 3L258 6L258 15L214 15L161 19Z"/>
      <path fill="#153567" d="M157 9L192 14L219 11L253 14L178 18L156 17Z"/>
      <path fill="#94cefc" d={low?'M100 13L91 28L51 26L47 22L50 19L84 20L87 12Z':'M100 14L87 28L71 31L66 28L69 23L80 23L86 13Z'}/>
    </g>)}
    <path fill="#4482d5" d="M143 37Q168 29 183 37V65Q168 72 143 65Z"/>
    <path fill="#2378ef" stroke="#5fd8ff" d="M78 50Q73 22 106 26L140 36L161 34L161 68L140 66L106 76Q73 80 78 50Z"/>
    <path fill="#59d6ff" d="M88 31L103 28L135 38L105 37L96 46ZM88 71L103 74L135 64L105 65L96 56Z"/>
    <path fill="#164da4" d="M103 51L122 46L153 40L148 49L155 60Z"/>
    <ellipse cx="74" cy="51" rx="17" ry="14" fill="#081933" stroke="#9fe6ff"/>
    <path d="M62 44L67 46L78 41L74 45L85 47" fill="#3c77ae"/>
  </g>;
}

export function PlacementArt({floor,front,angle,low,label}:{
  floor:boolean;front:boolean;angle:number;low:boolean;label:string;
}){
  const id=useId();
  const wide=floor&&!front;
  const end=floor?(low?128:158):253;
  const top=floor?(low?-42:-118):-15;
  const bottom=floor?(low?205:176):133;
  const right=floor?337:291;
  const fill=(name:string)=>'url(#'+id+name+')';
  return <svg viewBox="0 0 360 150" width="100%" role="img" aria-label={label} style={{display:'block'}}>
    <defs>
      <radialGradient id={id+'sky'} cx=".64" cy=".77" r=".76">
        <stop stopColor="#164f99"/><stop offset="1" stopColor="#060f24"/>
      </radialGradient>
      <linearGradient id={id+'cone'} x1="0" y1={wide?1:0} x2={wide?0:1} y2="0">
        <stop stopColor="#43eaff" stopOpacity=".58"/>
        <stop offset="1" stopColor="#157fff" stopOpacity=".08"/>
      </linearGradient>
      <radialGradient id={id+'glow'}>
        <stop stopColor="#00eaff" stopOpacity=".58"/><stop offset="1" stopColor="#00bcff" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id+'case'} x2="1" y2="1">
        <stop stopColor="#5075a4"/><stop offset=".42" stopColor="#142954"/><stop offset=".8" stopColor="#0b1831"/><stop offset="1" stopColor="#376eb3"/>
      </linearGradient>
    </defs>
    <rect width="360" height="150" fill={fill('sky')}/>
    {!wide && <g>
      {Array.from({length:25},(_,i)=>{
        const y=52+Math.sin(i*47)*18+i%4*6;
        return <g key={i} opacity=".45">
          <path d={`M${i*15} 92V${y}h12V92`} fill="#051631"/>
          <path d={`M${i*15+3} ${y+3}v16m5 -14v12`} stroke={i%3?'#318ddd':'#9866ff'} opacity=".57" strokeWidth="2" strokeDasharray="1 3"/>
        </g>;
      })}
      <path d="M0 91H360V150H0Z" fill="#071832" opacity=".78"/>
      <path d="M0 91H360" stroke="#359fff" opacity=".62"/>
    </g>}
    <g stroke="#4593ed" opacity=".18" strokeWidth=".8">
      {Array.from({length:21},(_,i)=><path key={i} d={wide?`M${i*22} 0l-46 150`:`M${i*21-30} 91L${i*56-380} 150`}/>)}
      {(wide?[10,30,50,70,90,110,130]:[96,103,113,127,146]).map(y=><path key={y} d={'M0 '+y+'h360'}/>)}
    </g>
    <ellipse cx={wide?180:51} cy="121" rx="54" ry="11" fill={fill('glow')}/>
    {wide?<g>
      <path d="M180 104L43 12H342Z" fill={fill('cone')}/>
      <path d="M180 104L43 12M180 104L342 12" stroke="#45dbff" strokeDasharray="4 4" fill="none"/>
      <Mat low={low}/>
      <path d="M187 87L180 105" stroke="#66f9ed" strokeWidth="2" strokeDasharray="3 3"/>
    </g>:<g>
      <path d={`M55 82L${right} ${top}V${bottom}Z`} fill={fill('cone')}/>
      <path d={`M55 82L${right} ${top}M55 82L${right} ${bottom}`} stroke="#52d6ff" opacity=".85" fill="none" strokeDasharray="4 4"/>
      {floor?<FloorPose low={low}/>:<>
        <ellipse cx="259" cy="119" rx="46" ry="8" fill={fill('glow')} stroke="#54dcff"/>
        <Athlete side={!front}/>
      </>}
      <g fill="#69f4e4" stroke="#69f4e4">
        <path d={'M56 135H'+end} strokeDasharray="3 3"/>
        <path d={'M55 130V140M'+end+' 130V140M56 135l6 -3v6ZM'+end+' 135l-6 -3v6Z'}/>
      </g>
    </g>}
    <g transform={wide?'translate(180 118) rotate(-90) scale(.95) translate(-48 -99)':'rotate(-'+angle+' 52 121)'}>
      <rect x="36" y="74" width="25" height="47" rx="5" fill="#1063a9" stroke="#74e7ff" strokeWidth="1.4"/>
      <rect x="33" y="74" width="24" height="47" rx="5" fill={fill('case')} stroke="#d1eeff" strokeWidth="1.3"/>
      <rect x="36" y="77" width="9" height="14" rx="3" fill="#071832" stroke="#5f93b9"/>
      <circle cx="40.5" cy="81" r="2" fill="#76b5ff"/><circle cx="40.5" cy="87" r="2" fill="#4774ba"/>
      <path d="M45 95L40 103H44L42 108L50 99H46L49 95Z" fill="#6cbdff"/>
      <circle cx="61" cy="82" r="12" fill={fill('glow')}/>
      <circle cx="61" cy="82" r="2.5" fill="#cbffff"/>
    </g>
  </svg>;
}
