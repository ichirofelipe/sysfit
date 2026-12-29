import { useState } from 'react';
import { Expand } from 'lucide-react';
import { Popup } from '../Popup/Popup';
import { CATEGORY_COLORS, lookupExerciseMedia, lookupExercisePosePreviewAsset, type ExerciseMedia } from '../../lib/exerciseMedia';
import styles from './ExercisePostureCard.module.css';

const jumpArt = lookupExercisePosePreviewAsset('Jump squats');
const sequences:Record<string, [number|string,string][]> = {
  'Bodyweight squats':[[0,'Stand'],[1,'Squat'],[0,'Return']],
  'Push-ups':[[3,'Extend'],[4,'Lower'],[3,'Return']],
  'Burpees':[[6,'Crouch'],[3,'Plank'],[6,'Return'],[jumpArt,'Jump']],
  'Jump squats':[[1,'Squat'],[jumpArt,'Jump'],[1,'Land']],
};

interface ExercisePostureCardProps {
  media: ExerciseMedia;
  compact?: boolean;
  mini?: boolean;
}

export function ExercisePostureCard({ media, compact = false, mini = false }: ExercisePostureCardProps) {
  const color = CATEGORY_COLORS[media.category];
  const cues = compact ? media.coachingCues.slice(0, 1) : media.coachingCues;
  const [failedAsset, setFailedAsset] = useState<string>();
  const source = media.photoAsset ?? media.artwork;
  const available = source && source !== failedAsset;
  const illustration = available ? (
    <img
      src={source}
      alt={mini ? '' : `${media.exerciseName} pose`}
      decoding="async"
      className={styles.posePhoto}
      onError={() => setFailedAsset(source)}
    />
  ) : (
    <span className={styles.unavailable}>
      <img src="/badges/daily.svg" width={mini ? 30 : 56} height={mini ? 30 : 56} alt="" />
      {!mini && 'Illustration unavailable'}
    </span>
  );

  if (mini) return <span className={styles.miniCard}>{illustration}</span>;

  return (
    <div className={styles.card} style={{ borderColor: `${color}30` }}>
      <div className={styles.illustrationArea} style={{ background: `${color}08` }}>
        {illustration}
        <span className={styles.categoryBadge} style={{ color, borderColor: `${color}40` }}>
          {media.muscleGroup}
        </span>
      </div>
      {!compact && sequences[media.exerciseName] && <div className={styles.steps}>
        {sequences[media.exerciseName].map(([i,action],n)=><figure key={action}>
          <img loading="lazy" src={typeof i==='string'?i:'/arena/pose-'+i+'.webp'} alt=""/>
          <figcaption>{n+1}. {action}</figcaption>
        </figure>)}
      </div>}
      {cues.length > 0 && <div className={styles.cuesArea}>
        {cues.map(cue => (
          <div key={cue} className={styles.cueRow}>
            <span className={styles.cueDot} style={{ background: color }} />
            <span className={styles.cueText}>{cue}</span>
          </div>
        ))}
      </div>}
    </div>
  );
}

export function ExercisePreview({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const media = lookupExerciseMedia(name);
  return <>
    <button className={styles.preview} type="button" aria-label={`View ${name} illustration`}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <ExercisePostureCard media={media} mini />
      <Expand size={15} aria-hidden />
    </button>
    {open && <Popup title={name} eyebrow="Exercise guide" onClose={() => setOpen(false)}>
      <ExercisePostureCard media={media} />
    </Popup>}
  </>;
}
