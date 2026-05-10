import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, RankBadgeImg, ScanLines } from '../../components';
import type { FitnessGoal, Rank } from '../../domain/types';
import { getRankTheme } from '../../lib/rankColors';
import { readProgression } from '../../services/sessionPersistence';
import { updateProfileFields, uploadAvatar } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './EditProfileScreen.module.css';

const PROFILE_DISPLAY_KEY = 'sysfit-profile-display';
const BIO_MAX_LENGTH = 180;

type Pronoun = 'he/him' | 'she/her' | 'they/them';

interface FocusOption {
  id: FitnessGoal;
  label: string;
  icon: string;
  color: string;
}

const FOCUS_OPTIONS: FocusOption[] = [
  { id: 'strength', label: 'Strength', icon: '\u{1F4AA}', color: '#ff3a5c' },
  { id: 'endurance', label: 'Endurance', icon: '\u{1F525}', color: '#ffc040' },
  { id: 'weight-loss', label: 'Weight Loss', icon: '⚡', color: '#00ff88' },
  { id: 'general', label: 'General', icon: '⭐', color: '#00b8ff' },
];

const PRONOUN_OPTIONS: Pronoun[] = ['he/him', 'she/her', 'they/them'];

interface TrackerConfig {
  id: string;
  label: string;
  sub: string;
}

const TRACKERS: TrackerConfig[] = [
  { id: 'motion', label: 'Motion sensors', sub: 'Detects form quality via device accelerometer' },
  { id: 'gps', label: 'GPS location', sub: 'Tracks outdoor sessions for distance + route' },
  { id: 'smartwatch', label: 'Smartwatch sync', sub: 'Heart rate and calorie data from wearable' },
];

interface ProfileDisplay {
  name: string;
  title: string;
  bio: string;
  pronoun?: Pronoun;
  focus?: FitnessGoal;
  tracking?: Record<string, boolean>;
  displayMode?: 'rank' | 'avatar';
}

function readProfile(): ProfileDisplay {
  try {
    const raw = localStorage.getItem(PROFILE_DISPLAY_KEY);
    if (raw) return JSON.parse(raw) as ProfileDisplay;
  } catch { /* ignore */ }
  return { name: 'Hunter Zero', title: 'Iron Willed', bio: '' };
}

export function EditProfileScreen() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.currentUser);

  const progression = readProgression();
  const rankKey = (progression.rank ?? 'E') as Rank;
  const theme = getRankTheme(rankKey);
  const isHighTier = ['S', 'SS', 'SSS', 'Monarch'].includes(rankKey);

  const profile = readProfile();
  const initialName = profile.name === 'Hunter Zero' ? (currentUser?.name ?? profile.name) : profile.name;
  const [name, setName] = useState(initialName);
  const [title, setTitle] = useState(profile.title);
  const [bio, setBio] = useState(profile.bio || currentUser?.bio || '');
  const [pronoun, setPronoun] = useState<Pronoun>(profile.pronoun ?? currentUser?.pronoun ?? 'he/him');
  const [focus, setFocus] = useState<FitnessGoal>(profile.focus ?? currentUser?.preferredFocus ?? currentUser?.fitnessGoal ?? 'general');
  const [heightCm, setHeightCm] = useState(currentUser?.heightCm ?? 175);
  const [weightKg, setWeightKg] = useState(currentUser?.weightKg ?? 72);
  const [tracking, setTracking] = useState<Record<string, boolean>>(
    profile.tracking ?? { motion: false, gps: false, smartwatch: false },
  );
  const [saving, setSaving] = useState(false);
  const [displayMode, setDisplayMode] = useState<'rank' | 'avatar'>(
    profile.displayMode ?? currentUser?.displayMode ?? 'rank',
  );
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(currentUser?.avatarUrl);
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleAvatarClick() {
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !currentUser?.id) return;

    // Validate file type
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      alert('Please select a JPG, PNG, or WebP image.');
      return;
    }
    // Validate file size (5 MB max)
    if (file.size > 5 * 1024 * 1024) {
      alert('Image must be under 5 MB.');
      return;
    }

    // Show local preview immediately
    const previewUrl = URL.createObjectURL(file);
    setAvatarPreview(previewUrl);

    setUploading(true);
    try {
      const publicUrl = await uploadAvatar(currentUser.id, file);
      setAvatarUrl(publicUrl);
      setDisplayMode('avatar');
      await updateProfileFields(currentUser.id, { avatarUrl: publicUrl, displayMode: 'avatar' });
      useAuthStore.getState().syncUser({ ...currentUser, avatarUrl: publicUrl, displayMode: 'avatar' });
    } catch (err) {
      console.warn('[EditProfile] Avatar upload failed:', err);
      setAvatarPreview(undefined);
    }
    setUploading(false);

    // Reset file input so same file can be re-selected
    e.target.value = '';
  }

  async function handleSave() {
    setSaving(true);

    try {
      localStorage.setItem(
        PROFILE_DISPLAY_KEY,
      JSON.stringify({ name, title, bio, pronoun, focus, tracking, avatarUrl, displayMode }),
      );
    } catch { /* ignore */ }

    if (currentUser?.id) {
      try {
        await updateProfileFields(currentUser.id, {
          name,
          heightCm,
          weightKg,
          fitnessGoal: focus,
          bio,
          pronoun,
          preferredFocus: focus,
          avatarUrl,
          displayMode,
        });
        useAuthStore.getState().syncUser({
          ...currentUser,
          name,
          bio,
          pronoun,
          fitnessGoal: focus,
          preferredFocus: focus,
          heightCm,
          weightKg,
          avatarUrl,
          displayMode,
        });
      } catch (err) {
        console.warn('[EditProfile] Supabase save failed, localStorage only:', err);
      }
    }

    // Clean up preview blob URL
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);

    setSaving(false);
    navigate(-1);
  }

  function handleBioChange(value: string) {
    if (value.length <= BIO_MAX_LENGTH) {
      setBio(value);
    }
  }

  function toggleTracker(id: string) {
    setTracking((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const activeTrackerCount = Object.values(tracking).filter(Boolean).length;

  return (
    <div className={styles.screen} style={{ background: '#070710' }}>
      <ScanLines opacity={isHighTier ? 0.015 : 0.008} />
      <CornerBrackets color={`${theme.c}30`} />

      {/* Top bar with back + save */}
      <div
        className={styles.topBar}
        style={{
          borderBottom: `0.5px solid ${theme.c}25`,
          background: `linear-gradient(180deg, ${theme.c}10, transparent)`,
        }}
      >
        <div className={styles.topBarLeft}>
          <button
            className={styles.back}
            style={{ color: theme.c }}
            onClick={() => navigate(-1)}
            type="button"
          >
            &#x2039;
          </button>
          <span className={styles.heading} style={{ color: theme.c }}>
            Edit Profile
          </span>
        </div>
        <button
          className={styles.saveHeaderBtn}
          style={{
            background: `linear-gradient(135deg, ${theme.c}cc, ${theme.c}77)`,
          }}
          onClick={handleSave}
          disabled={saving}
          type="button"
        >
          {saving ? 'SAVING...' : 'SAVE'}
        </button>
      </div>

      <div className={styles.scrollArea}>
        {/* Avatar */}
        <div className={styles.avatarSection}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <div className={styles.avatarWrap} onClick={handleAvatarClick} role="button" tabIndex={0}>
            {(avatarPreview || avatarUrl) && displayMode === 'avatar' ? (
              <img
                src={avatarPreview || avatarUrl}
                alt="Profile"
                className={styles.avatarImg}
                onError={() => { setAvatarPreview(undefined); setAvatarUrl(undefined); setDisplayMode('rank'); }}
              />
            ) : (
              <RankBadgeImg rankKey={rankKey} size={84} />
            )}
            <div
              className={styles.avatarEditBtn}
              style={{ background: theme.c, boxShadow: `0 0 10px ${theme.c}` }}
            >
              {uploading ? (
                <span style={{ fontSize: 10, color: '#fff', fontWeight: 700 }}>...</span>
              ) : (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M2 9 L9 2 L10 3 L3 10 H2 V9Z M7 4 L8 5" stroke="#fff" strokeWidth="1.2" fill="none" />
                </svg>
              )}
            </div>
          </div>
          <div className={styles.avatarHint} style={{ color: theme.c }}>
            {uploading ? 'UPLOADING...' : 'TAP TO REPLACE'}
          </div>

          {/* Display mode toggle */}
          <div className={styles.displayToggle}>
            <button
              type="button"
              className={`${styles.togglePill} ${displayMode === 'rank' ? styles.togglePillActive : ''}`}
              style={{
                color: displayMode === 'rank' ? '#fff' : undefined,
                background: displayMode === 'rank' ? `linear-gradient(135deg, ${theme.c}cc, ${theme.c}77)` : undefined,
                borderColor: displayMode === 'rank' ? theme.c : undefined,
              }}
              onClick={() => setDisplayMode('rank')}
            >
              Rank badge
            </button>
            <button
              type="button"
              className={`${styles.togglePill} ${displayMode === 'avatar' ? styles.togglePillActive : ''}`}
              style={{
                color: displayMode === 'avatar' ? '#fff' : undefined,
                background: displayMode === 'avatar' ? `linear-gradient(135deg, ${theme.c}cc, ${theme.c}77)` : undefined,
                borderColor: displayMode === 'avatar' ? theme.c : undefined,
                opacity: avatarUrl ? 1 : 0.4,
              }}
              onClick={() => avatarUrl && setDisplayMode('avatar')}
              disabled={!avatarUrl}
            >
              Profile pic
            </button>
          </div>
        </div>

        {/* Hunter Name */}
        <div className={styles.fieldGroup}>
          <label className={styles.fieldLabel}>HUNTER NAME</label>
          <input
            className={styles.fieldInput}
            style={{ borderColor: `${theme.c}40` }}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
          />
        </div>

        {/* Pronouns */}
        <div className={styles.fieldGroup}>
          <label className={styles.fieldLabel}>PRONOUNS</label>
          <div className={styles.pronounRow}>
            {PRONOUN_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                className={`${styles.pronounPill} ${pronoun === p ? styles.pronounPillActive : ''}`}
                style={{
                  color: pronoun === p ? '#fff' : undefined,
                  background: pronoun === p ? `linear-gradient(135deg, ${theme.c}cc, ${theme.c}77)` : undefined,
                  borderColor: pronoun === p ? theme.c : undefined,
                }}
                onClick={() => setPronoun(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Active Title */}
        <div className={styles.fieldGroup}>
          <label className={styles.fieldLabel}>ACTIVE TITLE</label>
          <input
            className={styles.fieldInput}
            style={{ borderColor: `${theme.c}40` }}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
          />
        </div>

        {/* Bio */}
        <div className={styles.fieldGroup}>
          <div className={styles.fieldLabelRow}>
            <label className={styles.fieldLabel}>BIO</label>
            <span className={styles.charCount}>{bio.length}/{BIO_MAX_LENGTH}</span>
          </div>
          <textarea
            className={`${styles.fieldInput} ${styles.textarea}`}
            style={{ borderColor: `${theme.c}40` }}
            value={bio}
            onChange={(e) => handleBioChange(e.target.value)}
            placeholder="Short bio"
            rows={4}
          />
        </div>

        {/* Height & Weight */}
        <div className={styles.physicalGrid}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>HEIGHT</label>
            <div className={styles.unitInput} style={{ borderColor: `${theme.c}40` }}>
              <input
                type="number"
                className={styles.unitInputField}
                value={heightCm}
                onChange={(e) => setHeightCm(Number(e.target.value) || 0)}
              />
              <span className={styles.unitLabel} style={{ color: theme.c }}>cm</span>
            </div>
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>WEIGHT</label>
            <div className={styles.unitInput} style={{ borderColor: `${theme.c}40` }}>
              <input
                type="number"
                className={styles.unitInputField}
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
              />
              <span className={styles.unitLabel} style={{ color: theme.c }}>kg</span>
            </div>
          </div>
        </div>

        {/* Preferred Focus */}
        <div className={styles.fieldGroup}>
          <label className={styles.fieldLabel}>PREFERRED FOCUS</label>
          <div className={styles.focusGrid}>
            {FOCUS_OPTIONS.map((f) => {
              const selected = focus === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`${styles.focusTile} ${selected ? styles.focusTileActive : ''}`}
                  style={{
                    background: selected ? `${f.color}18` : undefined,
                    borderColor: selected ? f.color : undefined,
                    boxShadow: selected ? `0 0 14px ${f.color}30 inset` : undefined,
                  }}
                  onClick={() => setFocus(f.id)}
                >
                  <span
                    className={styles.focusIcon}
                    style={{
                      color: selected ? f.color : undefined,
                      textShadow: selected ? `0 0 10px ${f.color}` : undefined,
                    }}
                  >
                    {f.icon}
                  </span>
                  <span
                    className={styles.focusLabel}
                    style={{ color: selected ? f.color : undefined }}
                  >
                    {f.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tracking & Data */}
        <div className={styles.fieldGroup}>
          <div className={styles.fieldLabelRow}>
            <label className={styles.fieldLabel}>TRACKING &amp; DATA</label>
            <span className={styles.trackingCount} style={{ color: theme.c }}>
              {activeTrackerCount} of {TRACKERS.length} ON
            </span>
          </div>
          <div className={styles.trackingList}>
            {TRACKERS.map((t, i) => {
              const on = tracking[t.id] ?? false;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={styles.trackerRow}
                  style={{
                    borderBottom: i < TRACKERS.length - 1 ? '0.5px solid var(--color-border-subtle, #0f0e1e)' : 'none',
                  }}
                  onClick={() => toggleTracker(t.id)}
                >
                  <div className={styles.trackerInfo}>
                    <div className={styles.trackerLabel} style={{ color: on ? '#e8f4ff' : undefined }}>
                      {t.label}
                    </div>
                    <div className={styles.trackerSub}>{t.sub}</div>
                  </div>
                  <div
                    className={styles.toggle}
                    style={{
                      background: on ? theme.c : undefined,
                      borderColor: on ? theme.c : undefined,
                      boxShadow: on ? `0 0 10px ${theme.c}60` : undefined,
                    }}
                  >
                    <div
                      className={styles.toggleDot}
                      style={{ left: on ? 20 : 2 }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
          <p className={styles.trackingNote}>
            The system only collects data you explicitly authorize. Settings can be revoked anytime.
          </p>
        </div>

        {/* Danger zone */}
        <div className={styles.dangerZone}>
          <div className={styles.dangerLabel}>DANGER ZONE</div>
          <div className={styles.dangerActions}>
            <button
              type="button"
              className={styles.dangerBtn}
              onClick={() => navigate('/recalibration')}
            >
              RESET CALIBRATION
            </button>
            <button
              type="button"
              className={`${styles.dangerBtn} ${styles.dangerBtnFilled}`}
            >
              DELETE ACCOUNT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
