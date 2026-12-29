import { workoutArt } from './workoutArt';

// ──────────────────────────────────────────────
// Exercise Media Registry
// Maps exercise names to posture-reference data:
//  - category for accent color
//  - 2–3 coaching cues (alignment · breathing · control)
//  - illustrated movement, shared by previews and active sets
// ──────────────────────────────────────────────

export type ExerciseCategory =
  | 'upper-body'
  | 'lower-body'
  | 'core'
  | 'full-body'
  | 'cardio'
  | 'mobility';

export type IllustrationId =
  | 'push-up'
  | 'squat'
  | 'plank'
  | 'lunge'
  | 'deadlift'
  | 'bridge'
  | 'row'
  | 'overhead-press'
  | 'crunch'
  | 'dead-bug'
  | 'mountain-climber'
  | 'jump'
  | 'run'
  | 'hinge'
  | 'dip'
  | 'carry'
  | 'stretch'
  | 'generic';

export interface ExerciseMedia {
  /** Canonical exercise name (used as registry key) */
  exerciseName: string;
  category: ExerciseCategory;
  /** The bundled WebP artwork is illustrated, not photography. */
  primaryMediaType: 'illustration' | 'photo';
  /** Optional raster artwork for this movement. */
  photoAsset?: string;
  /** Movement family, independent of which variation is illustrated. */
  illustrationId: IllustrationId;
  artwork?: string;
  /** Coaching cues when available. */
  coachingCues: string[];
  /** Primary muscle group label shown on card */
  muscleGroup: string;
}


// ── Helpers ──────────────────────────────────

/** Normalize an exercise name to a consistent lookup key */
export function normalizeExerciseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Variations with the same pictured movement can reuse one image.
const sharedArt = new Map(Object.entries({
  'jump-squats': '/workouts/jump-squats-full.webp',
  'push-ups': workoutArt('upper-body'),
  'bodyweight-squats': workoutArt('lower-body'),
  plank: workoutArt('core-stability'),
  'run-intervals': workoutArt('cardio-endurance'),
  'arnold-press-lighter': '/workouts/arnold-press.webp',
  'good-mornings-bodyweight': '/workouts/good-mornings.webp',
  'dead-bug': '/workouts/dead-bugs.webp',
  'bird-dog': '/workouts/bird-dogs.webp',
  'hollow-body-hold': '/workouts/hollow-hold.webp',
  'squat-thrust': '/workouts/burpees-no-jump.webp',
  'cat-cow': '/workouts/cat-cow-stretch.webp',
}));

type Guide = Pick<ExerciseMedia, 'exerciseName' | 'category' | 'illustrationId' | 'muscleGroup' | 'coachingCues'>;

function movement(exerciseName: string, category: ExerciseCategory, illustrationId: IllustrationId, muscleGroup: string): Guide {
  return { exerciseName, category, illustrationId, muscleGroup, coachingCues: [] };
}

const REGISTRY: Guide[] = [
  movement('Wall push-ups', 'upper-body', 'push-up', 'Chest · Triceps'),
  movement('Close-grip push-ups', 'upper-body', 'push-up', 'Chest · Triceps'),
  movement('Prone Y raises', 'upper-body', 'row', 'Shoulders · Upper back'),
  movement('Dynamic upper-body warm-up', 'mobility', 'stretch', 'Upper body'),
  movement('Upper-body cool-down stretch', 'mobility', 'stretch', 'Upper body'),
  movement('Leg swings', 'mobility', 'stretch', 'Hips · Legs'),
  movement('Standing quad stretch', 'mobility', 'stretch', 'Quads'),
  movement('Barbell thrusters', 'full-body', 'overhead-press', 'Legs · Shoulders'),
  movement('Kettlebell swings', 'full-body', 'hinge', 'Hips · Glutes'),
  movement('Jump squats', 'lower-body', 'jump', 'Lower body'),
  movement('Box jumps', 'lower-body', 'jump', 'Lower body'),
  movement('Push press', 'full-body', 'overhead-press', 'Legs · Shoulders'),
  movement('Gentle mobility warm-up', 'mobility', 'stretch', 'Mobility'),
  // ── Upper Body ────────────────────────────
  {
    exerciseName: 'Push-ups',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps · Shoulders',
    coachingCues: [
      'Hands shoulder-width, elbows track 45° — not flared',
      'Exhale on the way up, inhale on the way down',
      'Keep hips neutral — no sagging or piking',
    ],
  },
  {
    exerciseName: 'Incline push-ups',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps',
    coachingCues: [
      'Hands elevated on bench or wall — reduces load',
      'Same elbow path as floor push-up',
      'Full range: chest touches surface at bottom',
    ],
  },
  {
    exerciseName: 'Knee push-ups',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps',
    coachingCues: [
      'Knees on floor — hips stay in line with torso',
      'Same hand placement as standard push-up',
      'Build until chest nearly touches the floor',
    ],
  },
  {
    exerciseName: 'Barbell bench press',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps · Shoulders',
    coachingCues: [
      'Bar lowers to the lower chest with wrists stacked over elbows',
      'Feet stay planted and the upper back stays tight on the bench',
      'Press explosively while keeping the ribcage controlled',
    ],
  },
  {
    exerciseName: 'Dumbbell bench press',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps · Shoulders',
    coachingCues: [
      'Lower dumbbells to chest level — slight tuck at elbows',
      'Exhale on the press; brace core throughout',
      'Control the descent — 2-second lowering phase',
    ],
  },
  {
    exerciseName: 'Cable chest press',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps · Shoulders',
    coachingCues: [
      'Brace the torso so the cables do not pull you off balance',
      'Press forward in a slight arc and finish with the chest squeezed',
      'Return slowly so tension stays on the chest the whole time',
    ],
  },
  {
    exerciseName: 'Floor press',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Triceps',
    coachingCues: [
      'Upper arms rest on floor at bottom — natural range limiter',
      'Press to full lockout, pause briefly',
      'Feet flat or raised — keep lower back neutral',
    ],
  },
  {
    exerciseName: 'Cable fly',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Chest · Front delts',
    coachingCues: [
      'Keep a soft bend in the elbows and move through the chest',
      'Bring the handles together in front without shrugging the shoulders',
      'Control the return so tension stays on the pecs',
    ],
  },
  {
    exerciseName: 'Pike push-ups',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Shoulders · Triceps',
    coachingCues: [
      'Hips high — body forms inverted V',
      'Lower crown of head toward floor, then push up',
      'Slow descent builds shoulder stability',
    ],
  },
  {
    exerciseName: 'Barbell overhead press',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Shoulders · Triceps · Core',
    coachingCues: [
      'Brace before each rep so the bar path stays vertical',
      'Move the head back just enough for the bar to travel overhead',
      'Lock out with biceps by the ears and ribs still down',
    ],
  },
  {
    exerciseName: 'Overhead press',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Shoulders · Triceps',
    coachingCues: [
      'Start at shoulder height — elbows slightly forward',
      'Press directly overhead, stack wrists over elbows',
      'Exhale forcefully at the top; ribs stay down',
    ],
  },
  {
    exerciseName: 'Cable shoulder press',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Shoulders · Triceps',
    coachingCues: [
      'Keep the handles just outside the shoulders at the start',
      'Press up without shrugging the traps toward the ears',
      'Lower under control so the cables keep constant tension',
    ],
  },
  {
    exerciseName: 'Arnold press',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Shoulders (all heads)',
    coachingCues: [
      'Start palms facing you — rotate to face out as you press',
      'Full rotation by the time arms are extended',
      'Control the rotation back on the way down',
    ],
  },
  {
    exerciseName: 'Arnold press (lighter)',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Shoulders (all heads)',
    coachingCues: [
      'Start palms facing you — rotate to face out as you press',
      'Full rotation by the time arms are extended',
      'Control the rotation back on the way down',
    ],
  },
  {
    exerciseName: 'Cable lateral raise',
    category: 'upper-body',
    illustrationId: 'overhead-press',
    muscleGroup: 'Side delts',
    coachingCues: [
      'Raise out to the side with a slight elbow bend and a quiet torso',
      'Stop around shoulder height instead of shrugging upward',
      'Lower slowly to keep constant cable tension',
    ],
  },
  {
    exerciseName: 'Shoulder taps',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Shoulders · Core',
    coachingCues: [
      'Feet slightly wider than a push-up to reduce hip sway',
      'Tap one shoulder at a time while keeping the ribs and hips square',
      'Move slowly enough that the torso stays stable',
    ],
  },
  {
    exerciseName: 'Seated cable rows',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Back · Biceps',
    coachingCues: [
      'Drive elbows back while keeping the chest proud',
      'Finish with the shoulder blades squeezed together',
      'Return slowly to full reach without losing posture',
    ],
  },
  {
    exerciseName: 'Barbell rows',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Back · Biceps · Posterior chain',
    coachingCues: [
      'Hinge and hold the torso steady before each pull',
      'Row the bar toward the lower ribs without yanking from the neck',
      'Lower with control and keep the brace through the whole set',
    ],
  },
  {
    exerciseName: 'Dumbbell rows',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Back · Biceps',
    coachingCues: [
      'Hinge from hips, flat back — row elbow toward hip',
      'Squeeze shoulder blade at the top',
      'Exhale on the pull; lower with control',
    ],
  },
  {
    exerciseName: 'Band pull-apart',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Rear delts · Upper back',
    coachingCues: [
      'Start with soft elbows and pull the band to chest width',
      'Lead from the shoulder blades instead of jutting the chin forward',
      'Keep the ribs down so the movement stays in the upper back',
    ],
  },
  {
    exerciseName: 'Cable face pulls',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Rear delts · Upper back · Rotator cuff',
    coachingCues: [
      'Pull the rope toward eye level with elbows high and wide',
      'Rotate the hands back at the finish to open the shoulders',
      'Return slowly so the shoulders stay packed the whole rep',
    ],
  },
  {
    exerciseName: 'Resistance band rows',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Back · Biceps',
    coachingCues: [
      'Anchor band low — pull elbows behind torso',
      'Keep wrists neutral throughout',
      'Hold contraction 1 second at peak',
    ],
  },
  {
    exerciseName: 'Lat pulldown',
    category: 'upper-body',
    illustrationId: 'carry',
    muscleGroup: 'Lats · Upper back · Biceps',
    coachingCues: [
      'Pull the bar toward the upper chest with elbows driving down',
      'Keep the chest lifted instead of yanking the neck forward',
      'Control the return to a full stretch without losing posture',
    ],
  },
  {
    exerciseName: 'Band-assisted rows',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Back · Biceps',
    coachingCues: [
      'Band reduces load at hardest point in range',
      'Initiate the pull from the scapula',
      'Full extension at bottom to stretch lats',
    ],
  },
  {
    exerciseName: 'Pull-ups',
    category: 'upper-body',
    illustrationId: 'carry',
    muscleGroup: 'Back · Biceps · Lats',
    coachingCues: [
      'Start from a dead hang with ribs down and shoulders packed',
      'Drive elbows toward the ribs instead of craning the neck over the bar',
      'Lower under control to full extension before the next rep',
    ],
  },
  {
    exerciseName: 'Inverted rows',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Back · Biceps · Core',
    coachingCues: [
      'Body straight from heels to shoulders',
      'Pull chest to bar — elbows track back',
      'Lower body stays rigid — no hip sag',
    ],
  },
  {
    exerciseName: 'Superman holds',
    category: 'upper-body',
    illustrationId: 'stretch',
    muscleGroup: 'Lower back · Glutes',
    coachingCues: [
      'Lie face down, lift arms and legs simultaneously',
      'Hold 2–3 seconds at the top',
      'Keep neck neutral — look at the floor',
    ],
  },
  {
    exerciseName: 'Tricep dips',
    category: 'upper-body',
    illustrationId: 'dip',
    muscleGroup: 'Triceps · Shoulders',
    coachingCues: [
      'Hands on surface behind you — fingertips forward',
      'Lower until elbows reach 90°, then press up',
      'Keep torso upright — limit shoulder strain',
    ],
  },
  {
    exerciseName: 'Tricep push-downs (band)',
    category: 'upper-body',
    illustrationId: 'dip',
    muscleGroup: 'Triceps',
    coachingCues: [
      'Anchor band overhead — elbows pinned to sides',
      'Push down to full extension, controlling band tension',
      'Don\'t let elbows flare — keep them tucked',
    ],
  },
  {
    exerciseName: 'Cable curls',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Biceps',
    coachingCues: [
      'Elbows stay pinned by the ribs while the cable provides constant tension',
      'Curl without rocking the torso or rolling the shoulders forward',
      'Lower slowly to keep the biceps loaded on the way down',
    ],
  },
  {
    exerciseName: 'Band bicep curls',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Biceps',
    coachingCues: [
      'Stand tall on the band and keep the elbows close to the torso',
      'Squeeze hard at the top without swinging the upper arms',
      'Control the band tension on the descent instead of letting it snap back',
    ],
  },
  {
    exerciseName: 'Hammer curls',
    category: 'upper-body',
    illustrationId: 'row',
    muscleGroup: 'Biceps · Forearms',
    coachingCues: [
      'Keep a neutral grip and wrists straight throughout the rep',
      'Curl with the elbows anchored under the shoulders',
      'Lower under control so the forearms stay loaded',
    ],
  },
  {
    exerciseName: 'Cable tricep pressdown',
    category: 'upper-body',
    illustrationId: 'dip',
    muscleGroup: 'Triceps',
    coachingCues: [
      'Pin the elbows close to the ribs and move only at the elbow joint',
      'Press to full extension with the shoulders staying down and back',
      'Let the handle rise slowly so the triceps stay under tension',
    ],
  },
  {
    exerciseName: 'Diamond push-ups',
    category: 'upper-body',
    illustrationId: 'push-up',
    muscleGroup: 'Triceps · Chest',
    coachingCues: [
      'Thumbs and forefingers form a diamond',
      'Elbows track back — not out to the sides',
      'Harder than standard: reduce reps to maintain form',
    ],
  },
  {
    exerciseName: 'Chin-up negatives',
    category: 'upper-body',
    illustrationId: 'carry',
    muscleGroup: 'Back · Biceps',
    coachingCues: [
      'Start at top — lower yourself for 3–5 seconds',
      'Full extension at bottom, don\'t drop fast',
      'Supinated grip (palms facing you)',
    ],
  },

  // ── Lower Body ────────────────────────────
  {
    exerciseName: 'Bodyweight squats',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Quads · Glutes · Hamstrings',
    coachingCues: [
      'Feet shoulder-width — toes 15–30° out',
      'Knees track over second toe — no caving inward',
      'Sit depth until thighs parallel; keep chest tall',
    ],
  },
  {
    exerciseName: 'Back squats',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Quads · Glutes · Core',
    coachingCues: [
      'Bar stays stacked over mid-foot throughout the rep',
      'Brace hard before each descent and keep the chest tall',
      'Drive up through the whole foot without letting knees collapse inward',
    ],
  },
  {
    exerciseName: 'Kettlebell goblet squats',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Quads · Glutes',
    coachingCues: [
      'Hold the kettlebell tight to the chest to stay upright',
      'Elbows stay inside the knees as you reach full depth',
      'Stand by driving evenly through both feet',
    ],
  },
  {
    exerciseName: 'Goblet squats',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Quads · Glutes',
    coachingCues: [
      'Hold dumbbell at chest — counterbalance helps depth',
      'Elbows inside knees at the bottom',
      'Drive through whole foot to stand',
    ],
  },
  {
    exerciseName: 'Leg press',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Quads · Glutes',
    coachingCues: [
      'Feet stay planted and knees track the same line as the toes',
      'Lower only as far as the hips stay stable and braced',
      'Press the platform away with control in both directions',
    ],
  },
  {
    exerciseName: 'Wall sit',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Quads · Glutes',
    coachingCues: [
      'Back flat against wall, thighs parallel to floor',
      'Knees directly above ankles — 90° angle',
      'Breathe steadily; don\'t hold your breath',
    ],
  },
  {
    exerciseName: 'Split squats',
    category: 'lower-body',
    illustrationId: 'lunge',
    muscleGroup: 'Quads · Glutes',
    coachingCues: [
      'Stationary stance — rear foot for balance only',
      'Lower rear knee toward floor, front shin stays vertical',
      'Drive through the front heel to come up',
    ],
  },
  {
    exerciseName: 'Reverse lunges',
    category: 'lower-body',
    illustrationId: 'lunge',
    muscleGroup: 'Quads · Glutes · Hamstrings',
    coachingCues: [
      'Step back — front knee stays behind the toes',
      'Rear knee lowers to hover above floor',
      'Return by driving through the front heel',
    ],
  },
  {
    exerciseName: 'Step-ups',
    category: 'lower-body',
    illustrationId: 'lunge',
    muscleGroup: 'Quads · Glutes',
    coachingCues: [
      'Full foot on the step — drive through heel',
      'Stand tall at the top before stepping back down',
      'Don\'t push off the floor foot — isolate the working leg',
    ],
  },
  {
    exerciseName: 'Kettlebell deadlifts',
    category: 'lower-body',
    illustrationId: 'deadlift',
    muscleGroup: 'Hamstrings · Glutes · Lower back',
    coachingCues: [
      'Keep the kettlebell close as you hinge at the hips',
      'Lats stay engaged so the shoulders do not round forward',
      'Push the floor away and finish tall with glutes squeezed',
    ],
  },
  {
    exerciseName: 'Romanian deadlifts',
    category: 'lower-body',
    illustrationId: 'deadlift',
    muscleGroup: 'Hamstrings · Glutes · Lower back',
    coachingCues: [
      'Hinge from hips — soft bend in knees',
      'Bar stays close to legs; feel hamstring stretch',
      'Neutral spine throughout — don\'t round at bottom',
    ],
  },
  {
    exerciseName: 'Good mornings',
    category: 'lower-body',
    illustrationId: 'deadlift',
    muscleGroup: 'Hamstrings · Lower back',
    coachingCues: [
      'Soft knees, then hinge the hips back without rounding the spine',
      'Only go as low as you can while maintaining the brace',
      'Return to standing by driving the hips forward under control',
    ],
  },
  {
    exerciseName: 'Good mornings (bodyweight)',
    category: 'lower-body',
    illustrationId: 'deadlift',
    muscleGroup: 'Hamstrings · Lower back',
    coachingCues: [
      'Hands behind head — hinge forward at hips',
      'Feel the hamstring stretch — stop before rounding',
      'Rise slowly with a neutral spine',
    ],
  },
  {
    exerciseName: 'Hip hinge reach',
    category: 'lower-body',
    illustrationId: 'deadlift',
    muscleGroup: 'Hamstrings · Glutes · Balance',
    coachingCues: [
      'Reach long through the free leg while the hips stay square',
      'Let the hinge come from the hips, not the spine',
      'Move slowly enough to own the balance on each rep',
    ],
  },
  {
    exerciseName: 'Single-leg deadlifts',
    category: 'lower-body',
    illustrationId: 'deadlift',
    muscleGroup: 'Hamstrings · Glutes · Balance',
    coachingCues: [
      'Standing leg soft — hinge and reach opposite hand toward floor',
      'Back leg lifts as counterweight — keep hips level',
      'Return by driving through the standing heel',
    ],
  },
  {
    exerciseName: 'Glute bridges',
    category: 'lower-body',
    illustrationId: 'bridge',
    muscleGroup: 'Glutes · Hamstrings',
    coachingCues: [
      'Feet flat, hip-width apart — drive heels into floor',
      'Squeeze glutes at the top; hold 2 seconds',
      'Lower with control — don\'t thud back to floor',
    ],
  },
  {
    exerciseName: 'Hip thrusts',
    category: 'lower-body',
    illustrationId: 'bridge',
    muscleGroup: 'Glutes · Hamstrings',
    coachingCues: [
      'Drive the hips to full extension while keeping the ribs down',
      'Pause at the top and squeeze the glutes hard',
      'Lower with control instead of dropping out of the rep',
    ],
  },
  {
    exerciseName: 'Hip thrusts (floor)',
    category: 'lower-body',
    illustrationId: 'bridge',
    muscleGroup: 'Glutes · Hamstrings',
    coachingCues: [
      'Upper back on bench; drive hips to full extension',
      'Chin tucks in — keep ribcage down',
      'Peak contraction: body forms straight line shoulder to knee',
    ],
  },
  {
    exerciseName: 'Donkey kicks',
    category: 'lower-body',
    illustrationId: 'bridge',
    muscleGroup: 'Glutes',
    coachingCues: [
      'On hands and knees — kick heel toward ceiling',
      'Keep hips level — don\'t rotate the pelvis',
      'Squeeze glute at the top; lower with control',
    ],
  },
  {
    exerciseName: 'Calf raises',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Calves (gastrocnemius)',
    coachingCues: [
      'Full extension — pause 1 second at top',
      'Lower slowly for full stretch at the bottom',
      'Stand on the edge of a step for added range',
    ],
  },
  {
    exerciseName: 'Seated calf raises',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Calves (soleus)',
    coachingCues: [
      'Knees at 90° — weight on knees or thighs',
      'Full range: floor at bottom, maximum height at top',
      'Soleus-dominant — great complement to standing raises',
    ],
  },
  {
    exerciseName: 'Single-leg calf raises',
    category: 'lower-body',
    illustrationId: 'squat',
    muscleGroup: 'Calves',
    coachingCues: [
      'One foot — hold a wall for balance only, not weight',
      'Full range of motion on each rep',
      'Harder than bilateral — reduce reps accordingly',
    ],
  },

  // ── Core ──────────────────────────────────
  {
    exerciseName: 'Plank',
    category: 'core',
    illustrationId: 'plank',
    muscleGroup: 'Core (anti-extension)',
    coachingCues: [
      'Elbows under shoulders — body straight from head to heel',
      'Breathe normally; don\'t hold your breath',
      'Squeeze glutes and quads — whole body is one unit',
    ],
  },
  {
    exerciseName: 'Dead bug',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Deep core · Anti-rotation',
    coachingCues: [
      'Lower back pressed into floor — maintain throughout',
      'Extend opposite arm and leg slowly; exhale on extension',
      'Control the return — don\'t rush',
    ],
  },
  {
    exerciseName: 'Dead bugs',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Deep core',
    coachingCues: [
      'Low back flat on floor — the key cue for this exercise',
      'Move only as far as you can without losing lower back contact',
      'Exhale fully at the extended position',
    ],
  },
  {
    exerciseName: 'Bird dog',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Core · Glutes · Lower back',
    coachingCues: [
      'On all fours — spine neutral, no arching',
      'Extend opposite arm and leg; hold 2 seconds',
      'Return to start before switching sides',
    ],
  },
  {
    exerciseName: 'Bird dogs',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Core · Glutes · Lower back',
    coachingCues: [
      'Hips stay level — place a water bottle on your back to check',
      'Reaching is secondary — stability is the point',
      'Slow and controlled wins over fast and sloppy',
    ],
  },
  {
    exerciseName: 'Mountain climbers',
    category: 'core',
    illustrationId: 'mountain-climber',
    muscleGroup: 'Core · Hip flexors · Shoulders',
    coachingCues: [
      'Hold high plank position — hips stay level',
      'Drive knees toward chest alternately; breathe rhythmically',
      'Faster cadence elevates heart rate; slower builds core',
    ],
  },
  {
    exerciseName: 'Side plank',
    category: 'core',
    illustrationId: 'plank',
    muscleGroup: 'Obliques · Lateral core',
    coachingCues: [
      'Elbow stacks directly under the shoulder with the ribs lifted away from the floor',
      'Keep the body in one long line instead of letting the hips sag backward',
      'Breathe steadily and squeeze the underside oblique through the hold',
    ],
  },
  {
    exerciseName: 'Bicycle crunches',
    category: 'core',
    illustrationId: 'crunch',
    muscleGroup: 'Obliques · Core',
    coachingCues: [
      'Hands loosely behind head — no neck pulling',
      'Rotate torso to touch elbow toward opposite knee',
      'Extend the other leg fully — full rotation not a nod',
    ],
  },
  {
    exerciseName: 'Cable Pallof press',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Deep core · Anti-rotation',
    coachingCues: [
      'Set the cable at chest height and square the ribs and hips before pressing',
      'Press straight out without letting the torso rotate toward the machine',
      'Return slowly so the trunk resists the pull the whole time',
    ],
  },
  {
    exerciseName: 'Pallof press iso',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Deep core · Anti-rotation',
    coachingCues: [
      'Press to full reach and hold with the shoulders down and ribs stacked',
      'The challenge is staying still — do not let the cable twist the torso',
      'Use slow nasal breathing to keep the brace on during the iso hold',
    ],
  },
  {
    exerciseName: 'Bodyweight brace hold',
    category: 'core',
    illustrationId: 'plank',
    muscleGroup: 'Deep core',
    coachingCues: [
      'Set the ribcage over the pelvis and brace as if preparing for a punch',
      'Keep the shoulders relaxed while the midsection stays fully engaged',
      'Use short controlled exhales to maintain pressure without lifting the ribs',
    ],
  },
  {
    exerciseName: 'Single-arm carry march',
    category: 'core',
    illustrationId: 'carry',
    muscleGroup: 'Obliques · Core · Grip',
    coachingCues: [
      'Stand tall under the load and avoid leaning away from the weighted side',
      'March one knee at a time while the hips stay level and quiet',
      'Move slowly enough that the carry challenges anti-side-bend control',
    ],
  },
  {
    exerciseName: 'Hollow body hold',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Core (anterior chain)',
    coachingCues: [
      'Flatten lower back into floor — arms and legs off ground',
      'The lower the legs, the harder — find the threshold',
      'Breathe steadily while maintaining tension',
    ],
  },
  {
    exerciseName: 'Hollow hold',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Core (anterior chain)',
    coachingCues: [
      'Flatten the low back into the floor before the arms and legs float',
      'Only lower the legs as far as the brace stays locked in',
      'Keep the breath smooth so the body tension comes from the trunk, not the neck',
    ],
  },
  {
    exerciseName: 'Single-leg deadlift reach',
    category: 'core',
    illustrationId: 'hinge',
    muscleGroup: 'Posterior chain · Core · Balance',
    coachingCues: [
      'Reach long through the free heel while the standing hip stays square',
      'Keep the torso and back leg moving as one piece from the hinge',
      'Own the balance on the return instead of snapping upright out of the rep',
    ],
  },
  {
    exerciseName: 'Leg raises',
    category: 'core',
    illustrationId: 'dead-bug',
    muscleGroup: 'Lower core · Hip flexors',
    coachingCues: [
      'Hands beside hips for support — press lower back down',
      'Keep legs together and relatively straight',
      'Lower slowly — eccentric phase builds more strength',
    ],
  },

  // ── Full Body ─────────────────────────────
  {
    exerciseName: 'Dumbbell thrusters',
    category: 'full-body',
    illustrationId: 'squat',
    muscleGroup: 'Legs · Shoulders · Core',
    coachingCues: [
      'Squat with dumbbells at shoulders — drive up into the press',
      'One fluid movement: the leg drive powers the press',
      'Exhale on the drive phase; fully lock out overhead',
    ],
  },
  {
    exerciseName: 'Burpees',
    category: 'full-body',
    illustrationId: 'jump',
    muscleGroup: 'Full body · Cardio',
    coachingCues: [
      'Jump back to plank — keep core braced, not sagging',
      'Chest to floor (or hover) then jump feet toward hands',
      'Land softly; use arms to absorb the jump',
    ],
  },
  {
    exerciseName: 'Burpees (no jump)',
    category: 'full-body',
    illustrationId: 'squat',
    muscleGroup: 'Full body',
    coachingCues: [
      'Same pattern — step back instead of jumping',
      'Great for high-rep sets and lower-impact sessions',
      'Keep a consistent rhythm: step, plank, step, stand',
    ],
  },
  {
    exerciseName: 'Squat thrust',
    category: 'full-body',
    illustrationId: 'squat',
    muscleGroup: 'Full body',
    coachingCues: [
      'Stand, squat, thrust feet back to plank, return, stand',
      'No jump at the top — lower intensity than a full burpee',
      'Keep the plank position tight each repetition',
    ],
  },

  // ── Cardio ────────────────────────────────
  {
    exerciseName: 'Warm-up walk',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Cardio warm-up',
    coachingCues: [
      'Start at an easy pace and let the arms swing naturally',
      'Keep the stride light and tall as breathing settles into rhythm',
      'Use the walk to raise temperature, not to push intensity yet',
    ],
  },
  {
    exerciseName: 'Treadmill intervals',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Full body · Cardio',
    coachingCues: [
      'Match the work pace quickly, then settle into efficient arm drive and cadence',
      'Keep the body leaning slightly forward from the ankles instead of the waist',
      'Use the recovery intervals to regain control without stepping off the rhythm',
    ],
  },
  {
    exerciseName: 'Bike intervals',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Legs · Cardio',
    coachingCues: [
      'Drive evenly through the pedals while keeping the upper body quiet',
      'Push the hard interval through the full circle, not just the downstroke',
      'Let the easy interval bring the breathing down without stopping the legs',
    ],
  },
  {
    exerciseName: 'Run intervals',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Full body · Cardio',
    coachingCues: [
      'Arms drive forward and back — not across the body',
      'Foot strikes under the hips — lean slightly forward',
      'Interval: hard effort then controlled recovery pace',
    ],
  },
  {
    exerciseName: 'Treadmill steady run',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Full body · Cardio',
    coachingCues: [
      'Lock into a sustainable pace where the breath stays under control',
      'Keep the arms relaxed and the stride landing under the hips',
      'Let the treadmill set the rhythm while posture stays tall and quiet',
    ],
  },
  {
    exerciseName: 'Stationary bike ride',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Legs · Cardio',
    coachingCues: [
      'Pedal smoothly through the full circle with the torso steady',
      'Keep the shoulders relaxed and the hands light on the bars',
      'Use a pace you could hold while still breathing rhythmically',
    ],
  },
  {
    exerciseName: 'Steady jog',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Full body · Cardio',
    coachingCues: [
      'Keep the cadence even and the effort conversational',
      'Lean slightly forward from the ankles instead of folding at the hips',
      'Relax the jaw and shoulders so the run feels efficient, not forced',
    ],
  },
  {
    exerciseName: 'High knees',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Hip flexors · Core · Cardio',
    coachingCues: [
      'Drive knees to hip height — pump arms in sync',
      'Stay on the balls of your feet',
      'Breathe rhythmically — 2 in, 2 out',
    ],
  },
  {
    exerciseName: 'High knees intervals',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Hip flexors · Core',
    coachingCues: [
      'Work interval: maximum knee drive and arm pump',
      'Recovery: march in place to bring HR down',
      'Core stays braced — upright posture throughout',
    ],
  },
  {
    exerciseName: 'Marching in place',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Hip flexors · Core (low intensity)',
    coachingCues: [
      'Lift knees to hip level if able — or comfortable height',
      'Arms swing naturally opposite to legs',
      'Use as active recovery between harder intervals',
    ],
  },
  {
    exerciseName: 'Marching reset',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Cardio recovery',
    coachingCues: [
      'Use a controlled march to bring the heart rate down without fully stopping',
      'Lift through the ribs and keep the steps rhythmic instead of collapsing forward',
      'Let the breath settle before the next effort block begins',
    ],
  },
  {
    exerciseName: 'Jumping jacks',
    category: 'cardio',
    illustrationId: 'jump',
    muscleGroup: 'Full body · Cardio',
    coachingCues: [
      'Land with knees soft — absorb impact through the legs',
      'Arms fully overhead on the open phase',
      'Steady breathing — don\'t hold breath',
    ],
  },
  {
    exerciseName: 'Step jacks',
    category: 'cardio',
    illustrationId: 'jump',
    muscleGroup: 'Full body (low impact)',
    coachingCues: [
      'Step side to side instead of jumping — lower impact',
      'Same arm reach as regular jumping jacks',
      'Great for recovery days or knee sensitivity',
    ],
  },
  {
    exerciseName: 'Jump rope intervals',
    category: 'cardio',
    illustrationId: 'jump',
    muscleGroup: 'Calves · Core · Cardio',
    coachingCues: [
      'Stay on the balls of your feet — small jumps',
      'Wrists do the turning — elbows close to sides',
      'Work: max speed / Rest: slow bounce or step over rope',
    ],
  },
  {
    exerciseName: 'Step touch',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Full body (low impact)',
    coachingCues: [
      'Step to one side, bring feet together — step to other side',
      'Add arm swing for more calorie burn',
      'Good active recovery between intervals',
    ],
  },

  // ── Mobility / Recovery ───────────────────
  {
    exerciseName: 'Cool-down walk',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Cardio recovery',
    coachingCues: [
      'Ease the pace down so breathing gradually returns toward baseline',
      'Let the arms swing naturally and keep the stride light and relaxed',
      'Use the walk to recover, not to squeeze in extra effort',
    ],
  },
  {
    exerciseName: 'Brisk walk',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Cardio',
    coachingCues: [
      'Move with purpose and keep the torso tall while the arms drive naturally',
      'Stride quickly without overreaching in front of the body',
      'Maintain a pace where the breath is elevated but still controlled',
    ],
  },
  {
    exerciseName: 'EMOM push pace',
    category: 'cardio',
    illustrationId: 'run',
    muscleGroup: 'Cardio conditioning',
    coachingCues: [
      'Start each minute decisively, then settle into a repeatable push pace',
      'Leave enough margin that the later rounds still look mechanically clean',
      'Use the rest remainder to reset the breath before the next minute starts',
    ],
  },
  {
    exerciseName: 'World\'s greatest stretch',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Hip flexors · T-spine · Hamstrings',
    coachingCues: [
      'Lunge forward, open elbow to the floor beside foot',
      'Rotate top arm to sky; follow with your eyes',
      'Move slowly — hold each position 1–2 seconds',
    ],
  },
  {
    exerciseName: 'Cat-cow stretch',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Spine · Core',
    coachingCues: [
      'Exhale into flexion and inhale into extension so the spine moves with the breath',
      'Think about segmenting each part of the back instead of rushing between the shapes',
      'Use the range that feels smooth and controlled rather than forcing bigger motion',
    ],
  },
  {
    exerciseName: 'Cat-cow',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Spine · Core',
    coachingCues: [
      'Exhale — round spine (cat); inhale — arch spine (cow)',
      'Move through each vertebra sequentially',
      'Set a steady 3-second breath pace',
    ],
  },
  {
    exerciseName: 'Hip 90/90 stretch',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Hips · Glutes · Rotation',
    coachingCues: [
      'Sit tall and rotate from the hips instead of collapsing the chest forward',
      'Move slowly between sides and pause where you feel clean rotational tension',
      'Let the breath stay relaxed so the stretch opens gradually instead of forcing range',
    ],
  },
  {
    exerciseName: 'Thoracic rotation',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'T-spine · Shoulders',
    coachingCues: [
      'Rotate through the upper back while keeping the hips and lower back quiet',
      'Reach long with the moving arm so the chest opens instead of just swinging the hand',
      'Exhale into the rotation, then inhale as you return to neutral under control',
    ],
  },
  {
    exerciseName: 'Foam roll (or self-massage)',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Recovery · Tissue quality',
    coachingCues: [
      'Move slowly and pause over tight areas rather than racing across the muscle',
      'Keep bodyweight supported enough that the pressure feels productive, not sharp',
      'Breathe normally and let the tissue relax before shifting to the next zone',
    ],
  },
  {
    exerciseName: 'Deep breathing',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Breathing · Recovery',
    coachingCues: [
      'Inhale through the nose and let the ribcage expand in all directions',
      'Exhale fully and softly so the torso settles instead of tensing up',
      'Keep the jaw, shoulders, and neck relaxed while the breath stays smooth and even',
    ],
  },
  {
    exerciseName: 'Hamstring floss',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Hamstrings · Nerve glide',
    coachingCues: [
      'Alternate knee extension and ankle movement gently without forcing the range',
      'Keep the spine tall so the glide comes from the leg instead of rounding the back',
      'Use smooth repetitions and stop short of any sharp pulling sensation',
    ],
  },
  {
    exerciseName: 'Ankle rocks',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Ankles · Calves',
    coachingCues: [
      'Drive the knee forward over the toes while the heel stays heavy on the floor',
      'Rock in and out slowly so the ankle learns the end range without bouncing',
      'Keep the arch active and the foot planted instead of rolling inward',
    ],
  },
  {
    exerciseName: 'Figure-four stretch',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Glutes · Hips',
    coachingCues: [
      'Cross the ankle securely and keep the flexed foot active to protect the knee',
      'Pull the leg in only until the glute stretch is clear and steady',
      'Let the lower back stay long against the floor rather than curling upward',
    ],
  },
  {
    exerciseName: 'Chest opener stretch',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Chest · Front shoulders',
    coachingCues: [
      'Open through the sternum while keeping the ribs from flaring excessively',
      'Think about broadening the collarbones instead of cranking the shoulder joint',
      'Breathe calmly and let the stretch accumulate over time rather than forcing it',
    ],
  },
  {
    exerciseName: 'Shoulder CARs',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Shoulders · Scapular control',
    coachingCues: [
      'Move the shoulder through the biggest circle you can while the torso stays still',
      'Reach long through the hand so the motion stays active instead of loose and floppy',
      'Slow the movement down at sticky points and keep the neck relaxed',
    ],
  },
  {
    exerciseName: 'Wall slides',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Upper back · Shoulders',
    coachingCues: [
      'Keep the ribs down and low back quiet as the arms travel up the wall',
      'Press lightly into the wall to feel the upper back and shoulder blades engage',
      'Only go as high as you can without losing contact or shrugging hard',
    ],
  },
  {
    exerciseName: 'Child\'s pose breathing',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Breathing · Back body',
    coachingCues: [
      'Sink the hips back comfortably and let the torso soften over the thighs',
      'Inhale into the back ribs so you feel expansion across the whole upper back',
      'Exhale slowly and let the shoulders, neck, and jaw melt with each breath',
    ],
  },
  {
    exerciseName: 'Box breathing',
    category: 'mobility',
    illustrationId: 'stretch',
    muscleGroup: 'Breathing · Recovery',
    coachingCues: [
      'Match the inhale, hold, exhale, and hold into calm even counts',
      'Keep the breath quiet and controlled rather than chasing the biggest breath possible',
      'Use the pauses to settle the heart rate and reset focus before the next block',
    ],
  },
  {
    exerciseName: 'Hip flexor stretch',
    category: 'mobility',
    illustrationId: 'lunge',
    muscleGroup: 'Hip flexors · Quads',
    coachingCues: [
      'Rear knee on floor — drive hip forward gently',
      'Upright torso; don\'t lean forward',
      'Hold 30–60 seconds per side',
    ],
  },
];

// ── Lookup function ───────────────────────────

// Use only registered keys to build URLs. Unknown names must not request guessed files.
const guides = new Map<string, ExerciseMedia>();
for (const guide of REGISTRY) {
  const key = normalizeExerciseName(guide.exerciseName);
  guides.set(key, {
    ...guide,
    primaryMediaType: 'illustration',
    artwork: sharedArt.get(key) ?? `/workouts/${key}.webp`,
  });
}

const aliases = new Map(Object.entries({
  'squats': 'bodyweight-squats',
  'forearm-plank': 'plank',
  'cable-rows': 'seated-cable-rows',
  'standing-march': 'marching-in-place',
  'walk-intervals': 'brisk-walk',
  'deep-breathing-reset': 'deep-breathing',
  'plyo-jumps': 'jump-squats',
}));

export const exerciseNames = REGISTRY.map(guide => guide.exerciseName);

export function lookupExerciseMedia(name: string): ExerciseMedia {
  const key = normalizeExerciseName(name);
  const found = guides.get(aliases.get(key) ?? key);
  if (found) return found;

  // Fallback: infer category from name heuristics
  const lower = name.toLowerCase();
  let category: ExerciseCategory = 'full-body';
  let illustrationId: IllustrationId = 'generic';
  let muscleGroup = 'Multiple muscle groups';

  if (/squat|lunge|leg|glute|calf|hip|quad|hamstring|deadlift/.test(lower)) {
    category = 'lower-body'; illustrationId = 'squat'; muscleGroup = 'Lower body';
  } else if (/push|press|row|pull|shoulder|chest|tricep|bicep|curl|fly/.test(lower)) {
    category = 'upper-body'; illustrationId = 'push-up'; muscleGroup = 'Upper body';
  } else if (/plank|crunch|core|ab|sit-up|hollow|dead bug/.test(lower)) {
    category = 'core'; illustrationId = 'plank'; muscleGroup = 'Core';
  } else if (/run|jump|sprint|cardio|interval|burpee|high knee|jack/.test(lower)) {
    category = 'cardio'; illustrationId = 'run'; muscleGroup = 'Cardio';
  } else if (/stretch|mobility|yoga|foam|roll|breathe/.test(lower)) {
    category = 'mobility'; illustrationId = 'stretch'; muscleGroup = 'Mobility';
  }

  return {
    exerciseName: name,
    category,
    primaryMediaType: 'illustration',
    illustrationId,
    muscleGroup,
    coachingCues: [
      'Maintain a neutral spine throughout',
      'Breathe steadily — exhale on the effort phase',
      'Control the movement: slow is strong',
    ],
  };
}

export function lookupExercisePosePreviewAsset(name: string): string {
  return lookupExerciseMedia(name).artwork ?? '/badges/daily.svg';
}

/** Category accent color aligned with the app design language */
export const CATEGORY_COLORS: Record<ExerciseCategory, string> = {
  'upper-body': '#00b8ff',
  'lower-body': '#00ff88',
  'core':       '#ffc040',
  'full-body':  '#3a9aff',
  'cardio':     '#ff3a5c',
  'mobility':   '#7ec8e8',
};
