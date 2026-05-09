// ──────────────────────────────────────────────
// System Fitness — Body Diagram Components
// Simplified schematic SVG body outlines with muscle zone highlighting.
// Style: geometric/abstract system scan aesthetic.
// ──────────────────────────────────────────────

interface BodyDiagramProps {
  highlightZones: string[];
  color: string;
  size?: number;
}

const ZONE_FILL_OPACITY = '40'; // hex alpha

// ── Zone path data (anterior view) ────────────────────────────────────────────

const ANTERIOR_ZONES: Record<string, string> = {
  // chest = pectorals
  chest: 'M28,52 L52,52 L54,60 L50,66 L30,66 L26,60Z',
  // shoulders = deltoids
  shoulders: 'M22,48 L28,48 L28,60 L22,56Z M52,48 L58,48 L58,56 L52,60Z',
  // triceps
  triceps: 'M18,60 L22,58 L22,78 L18,78Z M58,58 L62,60 L62,78 L58,78Z',
  // biceps
  biceps: 'M22,60 L28,62 L28,78 L22,78Z M52,62 L58,60 L58,78 L52,78Z',
  // quads
  quads: 'M30,92 L38,92 L37,122 L30,122Z M42,92 L50,92 L50,122 L43,122Z',
  // core = abs area
  core: 'M32,66 L48,66 L48,90 L32,90Z',
  // calves (anterior tibialis)
  calves: 'M30,124 L37,124 L36,148 L31,148Z M43,124 L50,124 L49,148 L44,148Z',
  // glutes (shown faintly from front)
  glutes: 'M30,86 L50,86 L50,94 L30,94Z',
};

const POSTERIOR_ZONES: Record<string, string> = {
  // back = upper back / lats area
  back: 'M28,52 L52,52 L54,66 L26,66Z',
  // lats = lat spread
  lats: 'M24,58 L28,54 L28,74 L24,68Z M52,54 L56,58 L56,68 L52,74Z',
  // biceps from behind
  biceps: 'M22,60 L28,62 L28,78 L22,78Z M52,62 L58,60 L58,78 L52,78Z',
  // shoulders from behind
  shoulders: 'M22,48 L28,48 L28,58 L22,54Z M52,48 L58,48 L58,54 L52,58Z',
  // hamstrings
  hamstrings: 'M30,94 L38,94 L37,122 L30,122Z M42,94 L50,94 L50,122 L43,122Z',
  // glutes
  glutes: 'M30,84 L50,84 L50,94 L30,94Z',
  // calves (gastrocnemius from behind)
  calves: 'M30,124 L37,124 L36,148 L31,148Z M43,124 L50,124 L49,148 L44,148Z',
};

// ── Shared body silhouette paths ──────────────────────────────────────────────

// Head + neck
const HEAD = 'M34,8 Q34,2 40,2 Q46,2 46,8 Q46,14 40,14 Q34,14 34,8Z';
const NECK = 'M37,14 L43,14 L43,20 L37,20Z';

// Torso
const TORSO = 'M26,24 Q24,20 28,20 L52,20 Q56,20 54,24 L56,48 L58,48 L58,52 L54,52 L54,88 L50,92 L30,92 L26,88 L26,52 L22,52 L22,48 L24,48Z';

// Arms
const LEFT_ARM = 'M22,52 L18,54 L14,72 L16,80 L18,82 L20,78 L22,78Z';
const RIGHT_ARM = 'M58,52 L62,54 L66,72 L64,80 L62,82 L60,78 L58,78Z';

// Legs
const LEFT_LEG = 'M30,92 L28,94 L28,120 L30,128 L31,150 L33,155 L37,155 L38,150 L37,128 L38,120 L38,94Z';
const RIGHT_LEG = 'M42,94 L42,120 L43,128 L42,150 L43,155 L47,155 L49,150 L50,128 L52,120 L52,94 L50,92Z';

function renderSilhouette(stroke: string) {
  return (
    <>
      <path d={HEAD} fill="#0d2a46" stroke={stroke} strokeWidth="0.8" />
      <path d={NECK} fill="#0d2a46" stroke={stroke} strokeWidth="0.5" />
      <path d={TORSO} fill="#0d2a46" stroke={stroke} strokeWidth="0.8" />
      <path d={LEFT_ARM} fill="#0d2a46" stroke={stroke} strokeWidth="0.8" />
      <path d={RIGHT_ARM} fill="#0d2a46" stroke={stroke} strokeWidth="0.8" />
      <path d={LEFT_LEG} fill="#0d2a46" stroke={stroke} strokeWidth="0.8" />
      <path d={RIGHT_LEG} fill="#0d2a46" stroke={stroke} strokeWidth="0.8" />
    </>
  );
}

function renderZones(
  zones: Record<string, string>,
  highlightZones: string[],
  color: string,
) {
  const isFullBody = highlightZones.includes('full-body');
  return Object.entries(zones).map(([zoneId, path]) => {
    const active = isFullBody || highlightZones.includes(zoneId);
    return (
      <path
        key={zoneId}
        d={path}
        fill={active ? `${color}${ZONE_FILL_OPACITY}` : 'transparent'}
        stroke={active ? color : 'transparent'}
        strokeWidth={active ? '0.8' : '0'}
        opacity={active ? 1 : 0}
      />
    );
  });
}

export function AnteriorBodyDiagram({ highlightZones, color, size = 80 }: BodyDiagramProps) {
  return (
    <svg
      width={size}
      height={size * 2}
      viewBox="0 0 80 160"
      fill="none"
      style={{ display: 'block' }}
    >
      {renderSilhouette('#0d2a46')}
      {renderZones(ANTERIOR_ZONES, highlightZones, color)}
    </svg>
  );
}

export function PosteriorBodyDiagram({ highlightZones, color, size = 80 }: BodyDiagramProps) {
  return (
    <svg
      width={size}
      height={size * 2}
      viewBox="0 0 80 160"
      fill="none"
      style={{ display: 'block' }}
    >
      {renderSilhouette('#0d2a46')}
      {renderZones(POSTERIOR_ZONES, highlightZones, color)}
    </svg>
  );
}

// ── Focus → diagram mapping ───────────────────────────────────────────────────

export interface FocusDiagramConfig {
  view: 'anterior' | 'posterior' | 'both';
  zones: string[];
}

/**
 * Map a (archetype, focus-option-id) pair to the body diagram config.
 * Uses the GDD §03 specification for which zones to highlight.
 */
export function getFocusDiagramConfig(archetypeId: string, focusId: string): FocusDiagramConfig {
  // Upper body
  if (archetypeId === 'upper-body') {
    switch (focusId) {
      case 'chest-triceps':  return { view: 'anterior', zones: ['chest', 'shoulders', 'triceps'] };
      case 'back-biceps':    return { view: 'posterior', zones: ['back', 'lats', 'biceps'] };
      case 'shoulders':      return { view: 'anterior', zones: ['shoulders'] };
      case 'arms':           return { view: 'anterior', zones: ['biceps', 'triceps'] };
      case 'full-upper':     return { view: 'anterior', zones: ['chest', 'shoulders', 'biceps', 'triceps'] };
    }
  }

  // Lower body
  if (archetypeId === 'lower-body') {
    switch (focusId) {
      case 'quads':              return { view: 'anterior', zones: ['quads', 'glutes'] };
      case 'hamstrings-glutes':  return { view: 'posterior', zones: ['hamstrings', 'glutes'] };
      case 'glutes':             return { view: 'posterior', zones: ['glutes'] };
      case 'calves':             return { view: 'posterior', zones: ['calves'] };
      case 'full-lower':         return { view: 'anterior', zones: ['quads', 'hamstrings', 'glutes', 'calves'] };
    }
  }

  // Full body — all biases highlight the full body
  if (archetypeId === 'full-body') {
    return { view: 'anterior', zones: ['full-body'] };
  }

  // Core stability
  if (archetypeId === 'core-stability') {
    return { view: 'anterior', zones: ['core'] };
  }

  // Cardio — desaturated full body
  if (archetypeId === 'cardio-endurance') {
    return { view: 'anterior', zones: ['full-body'] };
  }

  // Mobility — desaturated full body
  if (archetypeId === 'mobility-recovery') {
    return { view: 'anterior', zones: ['full-body'] };
  }

  // Fallback
  return { view: 'anterior', zones: ['full-body'] };
}
