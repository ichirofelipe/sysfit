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
