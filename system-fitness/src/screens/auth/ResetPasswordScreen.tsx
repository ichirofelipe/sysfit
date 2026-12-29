import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FieldInput } from '../../components';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './AuthScreen.module.css';

export function ResetPasswordScreen() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [account, setAccount] = useState<string | null>();
  const isReady = account !== undefined;
  const isAuthenticated = !!account && account === state?.recoveryId;
  // Recovery must still work if the hunter profile or training history fails to load.
  useEffect(() => {
    const { data } = getSupabaseBrowserClient().auth.onAuthStateChange((_event, session) => {
      setAccount(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const clearUser = useAuthStore((state) => state.clearUser);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const passwordsMatch = password.length >= 6 && password === confirmPassword;

  const handleSubmit = async () => {
    if (!passwordsMatch || loading || !isAuthenticated || !isReady) return;

    setLoading(true);
    setError('');

    try {
      await services.auth.updatePassword(password, account);
      setPassword('');
      setConfirmPassword('');
      setSaved(true);
      try {
        await services.auth.logOut('global');
        clearUser();
      } catch {
        setError('Password saved. Sign out manually on this device.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.screen}>


      <div className={styles.backRow}>
        <button className={styles.backBtn} onClick={() => navigate('/auth/login')}>← back</button>
      </div>

      <p className={styles.sysTag}>System - recovery protocol</p>
      <h1 className={styles.heading}>Choose a new password</h1>
      <p className={styles.sub}>
        Choose a password with at least six characters.
      </p>

      {!isReady && !saved && (
        <div className={styles.noteBox} style={{ marginBottom: 18 }}>
          Validating recovery session...
        </div>
      )}

      {isReady && !isAuthenticated && !saved && (
        <div className={styles.noteBox} style={{ marginBottom: 18 }}>
          Waiting for the account from your recovery email. If this persists, request a new email.
          <button className={styles.inlineActionBtn} onClick={() => navigate('/auth/forgot-password')}>Request a new link</button>
        </div>
      )}

      <form id="new-password" className={styles.form} onSubmit={e => { e.preventDefault(); void handleSubmit(); }}>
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
      </form>
      {confirmPassword && password !== confirmPassword && <p className={styles.errorMsg}>Passwords do not match.</p>}
      {error && <p role="alert" className={styles.errorMsg}>{error}</p>}

      {!saved ? (
        <button
          className={styles.submitBtn}
          form="new-password" type="submit"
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
          Password updated. Use your new password the next time you sign in.
        </div>
      )}
    </div>
  );
}
