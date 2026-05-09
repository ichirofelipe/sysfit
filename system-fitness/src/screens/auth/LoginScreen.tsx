import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CornerBrackets, FieldInput, ScanLines } from '../../components';
import type { UserProfile } from '../../domain/types';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './AuthScreen.module.css';

function getPostAuthRoute(user: UserProfile) {
  return user.onboardingComplete ? '/home' : '/onboarding/profile';
}

export function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const setUser = useAuthStore((state) => state.setUser);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState(() => {
    const state = location.state as { authError?: string } | null;
    return state?.authError ?? '';
  });

  const canSubmit = email.trim().length > 0 && password.length > 0;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setLoading(true);
    setError('');

    try {
      const user = await services.auth.logIn(email.trim(), password);
      setUser(user);
      navigate(getPostAuthRoute(user), { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError('');

    try {
      await services.auth.signInWithGoogle();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in failed.');
      setGoogleLoading(false);
    }
  };

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#00b8ff" />
      <div className={styles.backRow}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>← back</button>
      </div>

      <p className={styles.sysTag}>System - hunter login</p>
      <h1 className={styles.heading}>Welcome back</h1>
      <p className={styles.sub}>
        The system recognises your signature. Enter your credentials to resume tracking.
      </p>

      <div className={styles.form}>
        <FieldInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="your@email.com"
          autoComplete="email"
        />
        <FieldInput
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          autoComplete="current-password"
        />
      </div>

      {error && <p className={styles.errorMsg}>{error}</p>}

      <button
        className={styles.submitBtn}
        onClick={handleSubmit}
        disabled={!canSubmit || loading || googleLoading}
      >
        <span className={styles.shimmer} />
        {loading ? 'Authenticating...' : 'Log in'}
      </button>

      <div className={styles.divider}>
        <span className={styles.divLine} />
        <span className={styles.divLabel}>or</span>
        <span className={styles.divLine} />
      </div>

      <div className={styles.socialRow}>
        <button className={styles.socialBtn} onClick={handleGoogleSignIn} disabled={loading || googleLoading}>
          {googleLoading ? 'Redirecting...' : 'G Google'}
        </button>
      </div>

      <p className={styles.authLink}>
        <button onClick={() => navigate('/auth/forgot-password')}>Forgot password?</button>
        {'  ·  '}
        <button onClick={() => navigate('/auth/signup')}>New hunter</button>
      </p>
    </div>
  );
}
