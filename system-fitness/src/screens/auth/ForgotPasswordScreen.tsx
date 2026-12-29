import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FieldInput } from '../../components';
import { services } from '../../services';
import styles from './AuthScreen.module.css';

export function ForgotPasswordScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (email.trim().length === 0) return;

    setLoading(true);
    setError('');

    try {
      await services.auth.requestPasswordReset(email.trim());
      navigate('/auth/verify', { replace: true, state: { email: email.trim(), purpose: 'recovery', sentAt: Date.now() } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send recovery email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.screen}>


      <div className={styles.backRow}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>← back</button>
      </div>

      <p className={styles.sysTag}>System - recovery protocol</p>
      <h1 className={styles.heading}>Reset access</h1>
      <p className={styles.sub}>
        Enter your registered email to request a password reset.
      </p>

      <form id="recover" className={styles.form} onSubmit={event => {
        event.preventDefault();
        if (!loading) void handleSubmit();
      }}>
        <FieldInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="your@email.com"
          autoComplete="email"
          required disabled={loading}
        />
      </form>
      {error && <p role="alert" className={styles.errorMsg}>{error}</p>}
      <button className={styles.submitBtn} form="recover" type="submit" disabled={!email.trim() || loading}>
        {loading ? 'Sending...' : 'Send recovery email'}
      </button>
      <button className={styles.inlineActionBtn} disabled={loading} onClick={() =>
        navigate('/auth/verify', { state: { email: email.trim(), purpose: 'recovery' } })}>
        I have a recovery code
      </button>

      <p className={styles.authLink} style={{ marginTop: 24 }}>
        Remembered your credentials?{' '}
        <button onClick={() => navigate('/auth/login')}>Log in</button>
      </p>
    </div>
  );
}
