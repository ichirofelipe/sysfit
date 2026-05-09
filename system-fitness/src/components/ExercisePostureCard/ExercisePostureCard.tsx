import { useEffect, useState } from 'react';
import type { IllustrationId, ExerciseMedia } from '../../lib/exerciseMedia';
import { CATEGORY_COLORS } from '../../lib/exerciseMedia';
import styles from './ExercisePostureCard.module.css';

// ── SVG Posture Illustrations ──────────────────
// Each illustration is a geometric stick-figure in the primary exercise position.
// Coordinate space: 80×80 viewBox. Accent color injected by prop.

function PushUpIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="20" cy="20" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* spine / body */}
      <line x1="25" y1="22" x2="60" y2="34" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arm — bent, pushing */}
      <line x1="35" y1="26" x2="36" y2="38" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="36" y1="38" x2="30" y2="46" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* other arm */}
      <line x1="45" y1="29" x2="46" y2="41" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="46" y1="41" x2="52" y2="46" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs */}
      <line x1="60" y1="34" x2="64" y2="50" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="64" y1="50" x2="70" y2="55" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="60" y1="34" x2="62" y2="48" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      {/* floor line */}
      <line x1="20" y1="57" x2="72" y2="57" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function SquatIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso — leaning forward slightly in squat */}
      <line x1="40" y1="19" x2="38" y2="40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms out for balance */}
      <line x1="39" y1="27" x2="24" y2="32" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="39" y1="27" x2="54" y2="32" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* hips */}
      <line x1="38" y1="40" x2="30" y2="44" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="38" y1="40" x2="46" y2="44" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* bent knees */}
      <line x1="30" y1="44" x2="26" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="26" y1="56" x2="22" y2="64" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="46" y1="44" x2="52" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="52" y1="56" x2="58" y2="64" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="16" y1="65" x2="64" y2="65" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function PlankIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="15" cy="34" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* body — horizontal */}
      <line x1="20" y1="37" x2="66" y2="44" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* forearm on floor */}
      <line x1="28" y1="39" x2="25" y2="48" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="25" y1="48" x2="20" y2="48" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="41" x2="38" y2="48" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs */}
      <line x1="66" y1="44" x2="70" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="62" y1="44" x2="64" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="18" y1="57" x2="72" y2="57" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function LungeIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="12" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso upright */}
      <line x1="40" y1="17" x2="40" y2="36" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms */}
      <line x1="40" y1="24" x2="28" y2="30" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="24" x2="52" y2="30" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* front leg bent */}
      <line x1="40" y1="36" x2="30" y2="50" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="30" y1="50" x2="26" y2="64" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* rear leg extended back */}
      <line x1="40" y1="36" x2="52" y2="48" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="52" y1="48" x2="62" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="62" y1="56" x2="64" y2="64" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="20" y1="65" x2="70" y2="65" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function DeadliftIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head — hinging forward */}
      <circle cx="28" cy="18" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso angled / hip hinge */}
      <line x1="32" y1="21" x2="52" y2="40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms hanging to weight */}
      <line x1="38" y1="28" x2="40" y2="50" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="44" y1="33" x2="46" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs — slight knee bend */}
      <line x1="52" y1="40" x2="50" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="50" y1="56" x2="48" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="52" y1="40" x2="54" y2="55" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="54" y1="55" x2="56" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* weight at bottom (dumbbell approximation) */}
      <rect x="36" y="52" width="14" height="4" rx="1" fill="none" stroke={color} strokeWidth="1" opacity="0.6" />
      {/* floor */}
      <line x1="20" y1="67" x2="68" y2="67" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function BridgeIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head on floor */}
      <circle cx="14" cy="52" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* upper body — flat */}
      <line x1="19" y1="50" x2="38" y2="46" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* hips raised */}
      <line x1="38" y1="46" x2="44" y2="36" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* thighs angled down to feet on floor */}
      <line x1="44" y1="36" x2="52" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="44" y1="36" x2="56" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms along floor */}
      <line x1="24" y1="50" x2="20" y2="60" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="30" y1="48" x2="28" y2="60" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="10" y1="62" x2="62" y2="62" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function RowIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="24" cy="22" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso — hinged, parallel to floor */}
      <line x1="28" y1="25" x2="58" y2="34" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arm — pulling up (elbow high and back) */}
      <line x1="36" y1="28" x2="34" y2="38" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="34" y1="38" x2="30" y2="44" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* support arm on thigh */}
      <line x1="44" y1="31" x2="54" y2="42" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs — bent */}
      <line x1="58" y1="34" x2="60" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="60" y1="52" x2="62" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="20" y1="63" x2="68" y2="63" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function OverheadPressIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso */}
      <line x1="40" y1="19" x2="40" y2="42" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms overhead — locked out */}
      <line x1="40" y1="24" x2="24" y2="10" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="24" x2="56" y2="10" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* weights at hands */}
      <circle cx="22" cy="8" r="3" fill="none" stroke={color} strokeWidth="1" opacity="0.8" />
      <circle cx="58" cy="8" r="3" fill="none" stroke={color} strokeWidth="1" opacity="0.8" />
      {/* legs standing */}
      <line x1="40" y1="42" x2="34" y2="58" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="34" y1="58" x2="30" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="42" x2="46" y2="58" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="46" y1="58" x2="50" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="24" y1="67" x2="56" y2="67" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function CrunchIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head — lifted */}
      <circle cx="22" cy="36" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* upper body curled up */}
      <line x1="26" y1="38" x2="42" y2="46" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* hands behind head */}
      <line x1="24" y1="34" x2="18" y2="30" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="26" y1="34" x2="32" y2="28" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* lower back on floor */}
      <line x1="42" y1="46" x2="60" y2="50" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs bent — feet on floor */}
      <line x1="60" y1="50" x2="62" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="58" y1="50" x2="58" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="14" y1="63" x2="68" y2="63" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function DeadBugIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head on floor */}
      <circle cx="14" cy="40" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso on floor */}
      <line x1="19" y1="40" x2="52" y2="40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* one arm extended up */}
      <line x1="28" y1="40" x2="24" y2="22" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* other arm by side */}
      <line x1="36" y1="40" x2="40" y2="54" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
      {/* one leg extended */}
      <line x1="52" y1="40" x2="68" y2="36" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* other leg bent up (table-top) */}
      <line x1="48" y1="40" x2="46" y2="26" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      <line x1="46" y1="26" x2="54" y2="22" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      {/* floor */}
      <line x1="10" y1="55" x2="68" y2="55" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function MountainClimberIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="16" cy="28" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso — plank position */}
      <line x1="20" y1="30" x2="62" y2="40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms on floor */}
      <line x1="26" y1="32" x2="22" y2="44" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="38" y1="35" x2="34" y2="44" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* one knee driven forward */}
      <line x1="62" y1="40" x2="48" y2="48" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="48" y1="48" x2="42" y2="58" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* back leg extended */}
      <line x1="62" y1="40" x2="68" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="68" y1="52" x2="72" y2="60" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="18" y1="62" x2="75" y2="62" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function JumpIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head — elevated */}
      <circle cx="40" cy="10" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso */}
      <line x1="40" y1="15" x2="40" y2="36" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms raised / spread */}
      <line x1="40" y1="22" x2="22" y2="14" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="22" x2="58" y2="14" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs spread mid-jump */}
      <line x1="40" y1="36" x2="26" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="26" y1="52" x2="20" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="36" x2="54" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="54" y1="52" x2="60" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor — gap to show airborne */}
      <line x1="16" y1="68" x2="64" y2="68" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function RunIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="38" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso — slight forward lean */}
      <line x1="39" y1="19" x2="42" y2="38" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms — running position */}
      <line x1="40" y1="26" x2="24" y2="32" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="26" x2="54" y2="22" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* striding leg — forward */}
      <line x1="42" y1="38" x2="34" y2="52" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="34" y1="52" x2="28" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* trailing leg — behind & bent up */}
      <line x1="42" y1="38" x2="52" y2="46" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="52" y1="46" x2="56" y2="34" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="22" y1="64" x2="68" y2="64" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function DipIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="26" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso — lowered between parallel surfaces */}
      <line x1="40" y1="31" x2="40" y2="50" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms bent */}
      <line x1="40" y1="36" x2="20" y2="30" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="20" y1="30" x2="18" y2="22" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="36" x2="60" y2="30" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="60" y1="30" x2="62" y2="22" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* parallel bars */}
      <line x1="14" y1="22" x2="22" y2="22" stroke={color} strokeWidth="1.5" opacity="0.5" />
      <line x1="58" y1="22" x2="66" y2="22" stroke={color} strokeWidth="1.5" opacity="0.5" />
      {/* legs hanging */}
      <line x1="40" y1="50" x2="34" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="50" x2="46" y2="62" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function CarryIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso — upright */}
      <line x1="40" y1="19" x2="40" y2="42" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms above — hanging negatives */}
      <line x1="40" y1="22" x2="24" y2="10" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="22" x2="56" y2="10" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* bar */}
      <line x1="18" y1="8" x2="62" y2="8" stroke={color} strokeWidth="1.5" opacity="0.6" />
      {/* legs hanging */}
      <line x1="40" y1="42" x2="34" y2="58" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="34" y1="58" x2="32" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="42" x2="46" y2="58" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="46" y1="58" x2="48" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function StretchIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso side bend */}
      <line x1="40" y1="19" x2="44" y2="40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arm reaching overhead */}
      <line x1="40" y1="26" x2="22" y2="14" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* other arm relaxed */}
      <line x1="40" y1="26" x2="56" y2="36" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      {/* legs standing */}
      <line x1="44" y1="40" x2="38" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="38" y1="56" x2="34" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="44" y1="40" x2="50" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="50" y1="56" x2="54" y2="66" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* floor */}
      <line x1="28" y1="67" x2="60" y2="67" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

function GenericIllustration({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
      {/* head */}
      <circle cx="40" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.2" />
      {/* torso */}
      <line x1="40" y1="19" x2="40" y2="40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* arms */}
      <line x1="40" y1="26" x2="26" y2="34" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="26" x2="54" y2="34" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* legs */}
      <line x1="40" y1="40" x2="34" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="34" y1="56" x2="30" y2="64" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="40" y1="40" x2="46" y2="56" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="46" y1="56" x2="50" y2="64" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      {/* motion rings */}
      <circle cx="40" cy="40" r="28" fill="none" stroke={color} strokeWidth="0.4" opacity="0.2" />
      <circle cx="40" cy="40" r="20" fill="none" stroke={color} strokeWidth="0.4" opacity="0.15" />
      {/* floor */}
      <line x1="26" y1="65" x2="54" y2="65" stroke={color} strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

const ILLUSTRATION_MAP: Record<IllustrationId, React.FC<{ color: string }>> = {
  'push-up':          PushUpIllustration,
  'squat':            SquatIllustration,
  'plank':            PlankIllustration,
  'lunge':            LungeIllustration,
  'deadlift':         DeadliftIllustration,
  'bridge':           BridgeIllustration,
  'row':              RowIllustration,
  'overhead-press':   OverheadPressIllustration,
  'crunch':           CrunchIllustration,
  'dead-bug':         DeadBugIllustration,
  'mountain-climber': MountainClimberIllustration,
  'jump':             JumpIllustration,
  'run':              RunIllustration,
  'hinge':            DeadliftIllustration,
  'dip':              DipIllustration,
  'carry':            CarryIllustration,
  'stretch':          StretchIllustration,
  'generic':          GenericIllustration,
};

// ── Component ──────────────────────────────────

interface ExercisePostureCardProps {
  media: ExerciseMedia;
  /** compact = show only illustration + first cue (for tight spaces) */
  compact?: boolean;
  /** mini = 52×52 thumbnail only, no coaching cues — for inline block lists */
  mini?: boolean;
}

export function ExercisePostureCard({ media, compact = false, mini = false }: ExercisePostureCardProps) {
  const color = CATEGORY_COLORS[media.category];
  const IllustrationComponent = ILLUSTRATION_MAP[media.illustrationId] ?? GenericIllustration;
  const cues = compact ? media.coachingCues.slice(0, 1) : media.coachingCues;
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [media.exerciseName, media.photoAsset]);

  const showPhoto = media.primaryMediaType === 'photo' && !!media.photoAsset && !photoFailed;

  if (mini) {
    return (
      <div className={styles.miniCard} style={{ borderColor: `${color}30` }}>
        <div className={styles.miniIllustrationArea} style={{ background: `${color}08` }}>
          {showPhoto ? (
            <img
              src={media.photoAsset}
              alt={`${media.exerciseName} pose`}
              className={styles.posePhoto}
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <IllustrationComponent color={color} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.card} style={{ borderColor: `${color}30` }}>
      <div className={styles.illustrationArea} style={{ background: `${color}08` }}>
        {showPhoto ? (
          <img
            src={media.photoAsset}
            alt={`${media.exerciseName} pose`}
            className={styles.posePhoto}
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <IllustrationComponent color={color} />
        )}
        <span className={styles.categoryBadge} style={{ color, borderColor: `${color}40` }}>
          {media.muscleGroup}
        </span>
      </div>
      <div className={styles.cuesArea}>
        {cues.map((cue, i) => (
          <div key={i} className={styles.cueRow}>
            <span className={styles.cueDot} style={{ background: `${color}60` }} />
            <span className={styles.cueText}>{cue}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
