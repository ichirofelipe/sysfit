import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { completeCallback } from '../../services/authCallback';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './AuthScreen.module.css';

export function AuthCallbackScreen() {
  const { search, hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const reset = pathname === '/auth/reset-password';

  useEffect(() => {
    let cancelled = false;
    async function finish() {
      try {
        const result = await completeCallback(search, hash);
        if (cancelled) return;
        if (result.recovery) {
          navigate('/auth/new-password', { replace: true, state: { recoveryId: result.id } });
          return;
        }
        if (reset) throw new Error('This link is not a password reset. Request a new recovery email.');
        const user = await services.auth.getCurrentUser();
        if (cancelled) return;
        if (!user || user.id !== result.id) throw new Error('Sign-in could not be completed. Try logging in again.');
        const store = useAuthStore.getState();
        store.setUser(user);
        store.setReady(true);
        navigate(user.onboardingComplete ? '/feed' : user.hasSeenSRankPreview ? '/onboarding/profile' : '/onboarding/s-rank-preview', { replace: true });
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Sign-in failed. Try again.');
      }
    }
    void finish();
    return () => { cancelled = true; };
  }, [hash, navigate, reset, search]);

  return <main className={styles.screen}>
    <h1 className={styles.heading}>{error ? 'Link unavailable' : 'Checking your link…'}</h1>
    {error && <>
      <p className={styles.sub} role="alert">{error}</p>
      <Link className={styles.socialBtn} replace to="/auth/login">Return to login</Link>
      <Link className={styles.socialBtn} replace to={reset ? '/auth/forgot-password' : '/auth/verify'}>
        {reset ? 'Request recovery email' : 'Verify email or resend'}
      </Link>
    </>}
  </main>;
}
