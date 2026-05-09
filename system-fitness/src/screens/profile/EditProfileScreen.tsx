import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styles from './EditProfileScreen.module.css';

const PROFILE_DISPLAY_KEY = 'sysfit-profile-display';

function readProfile(): { name: string; title: string; bio: string } {
  try {
    const raw = localStorage.getItem(PROFILE_DISPLAY_KEY);
    if (raw) return JSON.parse(raw) as { name: string; title: string; bio: string };
  } catch { /* ignore */ }
  return { name: 'Hunter Zero', title: 'Iron Willed', bio: '' };
}

export function EditProfileScreen() {
  const navigate = useNavigate();
  const [name, setName] = useState(() => readProfile().name);
  const [title, setTitle] = useState(() => readProfile().title);
  const [bio, setBio] = useState(() => readProfile().bio);

  function handleSave() {
    try {
      localStorage.setItem(PROFILE_DISPLAY_KEY, JSON.stringify({ name, title, bio }));
    } catch { /* ignore */ }
    navigate(-1);
  }

  return (
    <div className={styles.screen}>
      <div className={styles.topBar}>
        <button className={styles.back} onClick={() => navigate(-1)}>← Profile</button>
        <h1 className={styles.heading}>Edit profile</h1>
      </div>

      {/* Avatar */}
      <div className={styles.avatarSection}>
        <div className={styles.avatar}>
          <span className={styles.avatarLetter}>{name[0]}</span>
        </div>
        <button className={styles.changePhoto}>Change photo</button>
      </div>

      {/* Form fields */}
      <div className={styles.form}>
        <div className={styles.field}>
          <label className={styles.label}>Display name</label>
          <input
            className={styles.input}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Your name"
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Active title</label>
          <input
            className={styles.input}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Title"
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Bio</label>
          <textarea
            className={`${styles.input} ${styles.textarea}`}
            value={bio}
            onChange={e => setBio(e.target.value)}
            placeholder="Short bio"
            rows={3}
          />
        </div>
      </div>

      {/* Physical data (read-only) */}
      <div className={styles.physicalCard}>
        <p className={styles.physicalLabel}>// Physical data · Read-only</p>
        <p className={styles.physicalNote}>
          Physical stats are updated through calibration sessions, not manual entry.
        </p>
        <div className={styles.physicalRow}>
          <span className={styles.physicalKey}>Height</span>
          <span className={styles.physicalVal}>175 cm</span>
        </div>
        <div className={styles.physicalRow}>
          <span className={styles.physicalKey}>Weight</span>
          <span className={styles.physicalVal}>72 kg</span>
        </div>
        <button className={styles.recalBtn} onClick={() => navigate('/calibration')}>
          Run recalibration →
        </button>
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        <button className={styles.saveBtn} onClick={handleSave}>
          <span className={styles.saveBtnShimmer} />
          Save changes
        </button>
        <button className={styles.cancelBtn} onClick={() => navigate(-1)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
