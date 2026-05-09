import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, FieldInput, ScanLines } from '../../components';
import { services } from '../../services';
import styles from './AuthScreen.module.css';

export function SignupScreen() {
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null);

  const canSubmit = name.trim().length > 0 && email.trim().length > 0 && password.length >= 6;

  const handleSubmit = async () => {
    if (!canSubmit || verificationSentTo) return;

    setLoading(true);
    setError('');
    setStatus('');

    try {
      const nextEmail = email.trim();
      await services.auth.signUp(nextEmail, password, name.trim());
      setVerificationSentTo(nextEmail);
      setStatus('Verification request sent. If this email already existed, use resend below or delete the Auth user in Supabase before signing up again.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = verificationSentTo ?? email.trim();
    if (!targetEmail || resendLoading) return;

    setResendLoading(true);
    setError('');
    setStatus('');

    try {
      await services.auth.resendVerificationEmail(targetEmail);
      setVerificationSentTo(targetEmail);
      setStatus(`Verification email resent to ${targetEmail}. Check inbox and spam/promotions folders.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to resend verification email.');
    } finally {
      setResendLoading(false);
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

      <p className={styles.sysTag}>System - new hunter</p>
      <h1 className={styles.heading}>Create your profile</h1>
      <p className={styles.sub}>
        The system needs to identify you. Enter your credentials to begin registration.
      </p>

      <div className={styles.form}>
        <FieldInput
          label="Hunter name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your callsign"
          autoComplete="name"
          disabled={Boolean(verificationSentTo)}
        />
        <FieldInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="your@email.com"
          autoComplete="email"
          disabled={Boolean(verificationSentTo)}
        />
        <FieldInput
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="6+ characters"
          autoComplete="new-password"
          disabled={Boolean(verificationSentTo)}
        />
      </div>

      {error && <p className={styles.errorMsg}>{error}</p>}

      <button
        className={styles.submitBtn}
        onClick={verificationSentTo ? () => navigate('/auth/login') : handleSubmit}
        disabled={(!canSubmit && !verificationSentTo) || loading || googleLoading || resendLoading}
      >
        <span className={styles.shimmer} />
        {verificationSentTo ? 'Back to login' : loading ? 'Registering...' : 'Send verification email'}
      </button>

      {status && <p className={styles.successMsg}>{status}</p>}

      {verificationSentTo && (
        <div className={styles.noteBox} style={{ marginTop: 16 }}>
          <p style={{ margin: 0 }}>
            Verification sent to <strong>{verificationSentTo}</strong>. Confirm your email, then log in to begin onboarding.
          </p>
          <button
            className={styles.inlineActionBtn}
            onClick={handleResendVerification}
            disabled={resendLoading || googleLoading || loading}
            type="button"
          >
            {resendLoading ? 'Resending...' : 'Resend verification email'}
          </button>
        </div>
      )}

      <div className={styles.divider}>
        <span className={styles.divLine} />
        <span className={styles.divLabel}>or</span>
        <span className={styles.divLine} />
      </div>

      <div className={styles.socialRow}>
        <button
          className={styles.socialBtn}
          onClick={handleGoogleSignIn}
          disabled={loading || googleLoading || resendLoading || Boolean(verificationSentTo)}
        >
          {googleLoading ? 'Redirecting...' : 'G Google'}
        </button>
      </div>

      <p className={styles.authLink}>
        Already registered?{' '}
        <button onClick={() => navigate('/auth/login')}>Log in</button>
      </p>
    </div>
  );
}
