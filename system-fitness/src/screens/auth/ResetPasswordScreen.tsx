import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, FieldInput, ScanLines } from '../../components';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './AuthScreen.module.css';

export function ResetPasswordScreen() {
  const navigate = useNavigate();
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const clearUser = useAuthStore((state) => state.clearUser);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const passwordsMatch = password.length >= 6 && password === confirmPassword;

  const handleSubmit = async () => {
    if (!passwordsMatch) return;

    setLoading(true);
    setError('');

    try {
      await services.auth.updatePassword(password);
      await services.auth.logOut();
      clearUser();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#00b8ff" />
      <div className={styles.backRow}>
        <button className={styles.backBtn} onClick={() => navigate('/auth/login')}>← back</button>
      </div>

      <p className={styles.sysTag}>System - recovery protocol</p>
      <h1 className={styles.heading}>Choose a new password</h1>
      <p className={styles.sub}>
        Set a fresh access key for your hunter profile. Use the recovery link from your email before this session expires.
      </p>

      {!isReady && !saved && (
        <div className={styles.noteBox} style={{ marginBottom: 18 }}>
          Validating recovery session...
        </div>
      )}

      {isReady && !isAuthenticated && !saved && (
        <div className={styles.noteBox} style={{ marginBottom: 18 }}>
          No active recovery session was detected. Open the password reset link from your email again, then return here to set a new password.
        </div>
      )}

      <div className={styles.form}>
        <FieldInput
          label="New password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="6+ characters"
          autoComplete="new-password"
          disabled={!isReady || !isAuthenticated || saved || loading}
        />
        <FieldInput
          label="Confirm password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repeat password"
          autoComplete="new-password"
          disabled={!isReady || !isAuthenticated || saved || loading}
        />
      </div>

      {error && <p className={styles.errorMsg}>{error}</p>}

      {!saved ? (
        <button
          className={styles.submitBtn}
          onClick={handleSubmit}
          disabled={!isReady || !isAuthenticated || !passwordsMatch || loading}
        >
          <span className={styles.shimmer} />
          {loading ? 'Updating...' : 'Update password'}
        </button>
      ) : (
        <button className={styles.submitBtn} onClick={() => navigate('/auth/login', { replace: true })}>
          <span className={styles.shimmer} />
          Return to login
        </button>
      )}

      {saved && (
        <div className={styles.noteBox} style={{ marginTop: 16 }}>
          Password updated. Sign in again with your new credentials to continue.
        </div>
      )}
    </div>
  );
}
