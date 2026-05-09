import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, FieldInput, ScanLines } from '../../components';
import { services } from '../../services';
import styles from './AuthScreen.module.css';

export function ForgotPasswordScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (email.trim().length === 0) return;

    setLoading(true);
    setError('');

    try {
      await services.auth.requestPasswordReset(email.trim());
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send recovery email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.screen}>
      <ScanLines />
      <CornerBrackets color="#00b8ff" />
      <div className={styles.backRow}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>← back</button>
      </div>

      <p className={styles.sysTag}>System - recovery protocol</p>
      <h1 className={styles.heading}>Reset access</h1>
      <p className={styles.sub}>
        The system will transmit a recovery link to your registered address.
      </p>

      <div className={styles.form}>
        <FieldInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="your@email.com"
          autoComplete="email"
          disabled={sent || loading}
        />
      </div>

      {error && <p className={styles.errorMsg}>{error}</p>}

      {!sent ? (
        <button
          className={styles.submitBtn}
          onClick={handleSubmit}
          disabled={email.trim().length === 0 || loading}
        >
          <span className={styles.shimmer} />
          {loading ? 'Sending...' : 'Send recovery link'}
        </button>
      ) : (
        <button className={styles.submitBtn} onClick={() => navigate('/auth/login')}>
          <span className={styles.shimmer} />
          Back to login
        </button>
      )}

      {sent && (
        <div className={styles.noteBox} style={{ marginTop: 16 }}>
          Transmission queued. Check your inbox - the recovery link expires in 15 minutes.
          If you don&apos;t see it, check your spam folder.
        </div>
      )}

      <p className={styles.authLink} style={{ marginTop: 24 }}>
        Remembered your credentials?{' '}
        <button onClick={() => navigate('/auth/login')}>Log in</button>
      </p>
    </div>
  );
}
