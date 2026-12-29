// The short instruction is for reading from the floor. The full explanation
// and the screen reader announcement remain available in the coaching panel.
const actions:[RegExp,string][]=[
  [/detection is slow/i,'Slow camera'],
  [/back to the top/i,'Back to top'],
  [/hips centered/i,'Center hips'],
  [/too close|arms cut off|step back to fit|phone back until/i,'Too close'],
  [/too low/i,'Too low'],
  [/move closer/i,'Too far'],
  [/tilt down/i,'Tilt down'],
  [/tilt up/i,'Tilt up'],
  [/raise the phone|raise it slightly/i,'Raise phone'],
  [/phone level/i,'Level phone'],
  [/one person|two outlines/i,'One person'],
  [/return to guard|hold your guard|hold guard|hands up/i,'Hands up'],
  [/center your shoulders/i,'Center up'],
  [/center yourself|center of the frame|body centered/i,'Center up'],
  [/shoulders, elbows|both arms in view/i,'Show arms'],
  [/both hands|hands planted|wrist/i,'Show hands'],
  [/show.*feet|heels and toes|ankle visible/i,'Show feet'],
  [/show.*legs|legs visible|legs in view/i,'Show legs'],
  [/forearm|bent elbows/i,'On forearms'],
  [/arm[s]? extended|extended arms/i,'Arms straight'],
  [/lower your chest/i,'Lower chest'],
  [/straighten your legs|legs straight/i,'Legs straight'],
  [/alignment|line up|straight plank/i,'Straighten up'],
  [/high plank/i,'High plank'],
  [/torso out|stand upright|stand tall|return to standing|standing tall/i,'Stand tall'],
  [/side-on|sideways|side view/i,'Turn sideways'],
  [/visible|return to view|return to frame|step into|full body|into frame|tracking lost|one full body/i,'Get in frame'],
  [/starting position|hold position|hold still|body detected|aligned/i,'Hold still'],
  [/controlled return/i,'Hold the top'],
  [/bend both elbows/i,'More depth'],
  [/bottom/i,'Pause low'],
  [/lower under control/i,'Lower down'],
  [/bend both knees|waiting for a squat|hip bend/i,'Bend knees'],
  [/hold reset/i,'Reset hold'],
  [/holding steady|continuous hold|timing uninterrupted/i,'Hold steady'],
  [/raise your hand/i,'Hand up'],
  [/lower your hand/i,'Hand down'],
  [/hand at shoulder/i,'Hand level'],
  [/opposite knee/i,'Switch legs'],
  [/one knee|knee to hip/i,'Knee up'],
  [/both heels to lift/i,'Heels up'],
  [/both heels to return/i,'Heels down'],
  [/both feet to clear/i,'Jump'],
  [/crouch/i,'Crouch'],
];

export function cameraHeadline(hint:string,countdown?:number){
  if(countdown)return 'Start in '+countdown;
  if(hint==='Return to extended arms')return 'Push up';
  if(/^Opening|^Verifying|^Checking|^Saving/i.test(hint))return '';
  return actions.find(([pattern])=>pattern.test(hint))?.[1]??'';
}
