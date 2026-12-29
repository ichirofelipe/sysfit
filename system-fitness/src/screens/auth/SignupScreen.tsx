import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FieldInput } from '../../components';
import { Brand } from '../../components/Hub/Hub';
import { ArrowLeft } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { localDemo } from '../../lib/supabase';
import { services } from '../../services';
import styles from './AuthScreen.module.css';

export function SignupScreen() {
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(localDemo ? 'Hunter123!' : '');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const canSubmit = name.trim().length > 0 && email.trim().length > 0 && password.length >= 6;

  const handleSubmit = async () => {
    if (!canSubmit || loading || googleLoading) return;

    setLoading(true);
    setError('');

    try {
      const nextEmail = email.trim();
      const signedIn = await services.auth.signUp(nextEmail, password, name.trim());
      if (signedIn) {
        useAuthStore.getState().setUser(signedIn);
        navigate(signedIn.onboardingComplete ? '/feed' : '/onboarding/s-rank-preview', { replace: true });
        return;
      }
      setPassword('');
      navigate('/auth/verify', { replace: true, state: { email: nextEmail, sentAt: Date.now() } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed.');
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
      <h1 className={styles.heading}>Create your profile</h1>
      <p className={styles.sub}>
        {localDemo ? 'Local demo · Use any new @example.test address and the prefilled test password. Accounts reset when the server restarts.' : 'Enter your details to begin registration.'}
      </p>

      <form id="credentials" className={styles.form} onSubmit={event => {
        event.preventDefault();
        if (!loading && !googleLoading) void handleSubmit();
      }}>
        <FieldInput
          label="Hunter name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your callsign"
          autoComplete="name"
          disabled={loading || googleLoading} required
        />
        <FieldInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={localDemo ? 'hunter@example.test' : 'your@email.com'}
          autoComplete="email"
          disabled={loading || googleLoading} required
        />
        <FieldInput
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="6+ characters"
          autoComplete="new-password"
          disabled={loading || googleLoading} required
        />
      </form>

      {error && <p role="alert" className={styles.errorMsg}>{error}</p>}

      <button
        className={styles.submitBtn}
        type="submit" form="credentials"
        disabled={!canSubmit || loading || googleLoading}
      >
        <span className={styles.shimmer} />
        {loading ? 'Registering...' : localDemo ? 'Create test account' : 'Send verification email'}
      </button>

      {!localDemo && <>
      <div className={styles.divider}>
        <span className={styles.divLine} />
        <span className={styles.divLabel}>or</span>
        <span className={styles.divLine} />
      </div>

      <div className={styles.socialRow}>
        <button
          className={styles.socialBtn}
          onClick={handleGoogleSignIn}
          disabled={loading || googleLoading}
        >
          {googleLoading ? 'Redirecting...' : 'Continue with Google'}
        </button>
      </div>

      </>}
      <p className={styles.authLink}>
        Already registered?{' '}
        <button onClick={() => navigate('/auth/login')}>Log in</button>
      </p>
    </div>
  );
}
