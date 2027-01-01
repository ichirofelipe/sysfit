import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FieldInput } from '../../components';
import { Brand } from '../../components/Hub/Hub';
import { ArrowLeft } from 'lucide-react';
import type { UserProfile } from '../../domain/types';
import { localDemo } from '../../lib/supabase';
import { demoHunterEmail } from '../../lib/demoHunter';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './AuthScreen.module.css';

function getPostAuthRoute(user: UserProfile) {
  return user.onboardingComplete ? '/feed' : user.hasSeenSRankPreview ? '/onboarding/profile' : '/onboarding/s-rank-preview';
}

export function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const setUser = useAuthStore((state) => state.setUser);

  const [email, setEmail] = useState(localDemo ? demoHunterEmail : '');
  const [password, setPassword] = useState(localDemo ? 'Hunter123!' : '');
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
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className={styles.screen}>
      <div className={styles.banner}>
        <button aria-label="Back to welcome" className={styles.backBtn} onClick={() => navigate('/welcome')}><ArrowLeft size={20}/></button>
        <Brand/>
      </div>
      <h1 className={styles.heading}>Welcome back</h1>
      <p className={styles.sub}>
        {localDemo ? 'Local demo · Use the prefilled account. Progress resets when the server restarts.' : 'Enter your credentials to resume tracking.'}
      </p>

      <form id="credentials" className={styles.form} onSubmit={event => {
        event.preventDefault();
        if (!loading && !googleLoading) void handleSubmit();
      }}>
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
      </form>

      {error && <p role="alert" className={styles.errorMsg}>{error}</p>}

      <button
        className={styles.submitBtn}
        type="submit" form="credentials"
        disabled={!canSubmit || loading || googleLoading}
      >
        <span className={styles.shimmer} />
        {loading ? 'Authenticating...' : 'Log in'}
      </button>

      {!localDemo && <>
      <div className={styles.divider}>
        <span className={styles.divLine} />
        <span className={styles.divLabel}>or</span>
        <span className={styles.divLine} />
      </div>

      <div className={styles.socialRow}>
        <button className={styles.socialBtn} onClick={handleGoogleSignIn} disabled={loading || googleLoading}>
          {googleLoading ? 'Redirecting...' : 'Continue with Google'}
        </button>
      </div>

      </>}
      <p className={styles.authLink}>
        {!localDemo && <><button onClick={() => navigate('/auth/forgot-password')}>Forgot password?</button>
        {'  ·  '}<button onClick={() => navigate('/auth/verify', { state: { email: email.trim() } })}>Verify email or resend</button>
        {'  ·  '}</>}
        <button onClick={() => navigate('/auth/signup')}>New hunter</button>
      </p>
    </div>
  );
}
