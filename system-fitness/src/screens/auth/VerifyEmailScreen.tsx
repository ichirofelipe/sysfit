import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { FieldInput } from '../../components';
import { Brand } from '../../components/Hub/Hub';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './AuthScreen.module.css';

export function VerifyEmailScreen() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const purpose = state?.purpose === 'recovery' ? 'recovery' : 'signup';
  const recovery = purpose === 'recovery';
  const [email, setEmail] = useState<string>(state?.email ?? '');
  const [code, setCode] = useState('');
  const [until, setUntil] = useState<number>(state?.sentAt ? state.sentAt + 60000 : 0);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState<'sending' | 'checking'>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  const address = email.trim();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (until <= Date.now()) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);

  async function resend() {
    if (busy || wait || !valid) return;
    setBusy('sending');
    setError('');
    setMessage('');
    try {
      if (recovery) await services.auth.requestPasswordReset(address);
      else await services.auth.resendVerificationEmail(address);
      setCode('');
      setMessage('Request accepted. If this address is eligible, look for the newest email, including in spam.');
      const sent = Date.now();
      setNow(sent);
      setUntil(sent + 60000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not request another email.');
    } finally { setBusy(undefined); }
  }

  async function verify() {
    if (busy || !valid || !/^\d{6,10}$/.test(code)) return;
    setBusy('checking');
    setMessage('');
    setError('');
    try {
      const id = await services.auth.verifyEmailCode(address, code, purpose);
      if (recovery) {
        navigate('/auth/new-password', { replace: true, state: { recoveryId: id } });
        return;
      }
      const user = await services.auth.getCurrentUser();
      if (!user || user.id !== id) throw new Error('Please log in to finish verification.');
      const auth = useAuthStore.getState();
      auth.setUser(user);
      auth.setReady(true);
      navigate(user.onboardingComplete ? '/feed' : user.hasSeenSRankPreview ? '/onboarding/profile' : '/onboarding/s-rank-preview', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check this code.');
    } finally { setBusy(undefined); }
  }

  return <main className={styles.screen}>
    <div className={styles.banner}>
      <Link className={styles.backBtn} aria-label="Back to login" to="/auth/login" replace><ArrowLeft size={20}/></Link>
      <Brand/>
    </div>
    <h1 className={styles.heading}>{recovery ? 'Reset your password' : 'Verify your email'}</h1>
    <p className={styles.sub}>Open the latest link on the device where you started. If your email includes a code, enter it here instead.</p>
    <form className={styles.form} onSubmit={e => { e.preventDefault(); void verify(); }}>
      <FieldInput label="Email" type="email" autoComplete="email" required value={email} disabled={!!busy}
        placeholder="your@email.com" onChange={e => { setEmail(e.target.value); setCode(''); setError(''); setMessage(''); }}/>
      <FieldInput label="Email code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code}
        disabled={!!busy} placeholder="Enter code" onChange={e => setCode(e.target.value.replace(/\s/g, ''))}/>
      {error && <p className={styles.errorMsg} role="alert">{error}</p>}
      <button className={styles.submitBtn} disabled={!valid || !/^\d{6,10}$/.test(code) || !!busy}>
        {busy === 'checking' ? 'Checking…' : 'Verify code'}
      </button>
    </form>
    <section className={styles.noteBox}>
      <MailCheck size={20}/>
      <p role="status">{message || 'No email yet? Check the address and your spam folder. If you already verified your email, log in with your password.'}</p>
      <button type="button" className={styles.inlineActionBtn} disabled={!valid || !!busy || wait > 0} onClick={resend}>
        {busy === 'sending' ? 'Requesting…' : wait ? 'Resend in '+wait+'s' : recovery ? 'Resend recovery email' : 'Resend verification email'}
      </button>
    </section>
    <p className={styles.authLink}><button disabled={!!busy} onClick={() => navigate('/auth/login', { replace: true })}>Back to login</button></p>
  </main>;
}
