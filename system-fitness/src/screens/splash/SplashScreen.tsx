import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../stores/useAuthStore';
import { CornerBrackets } from '../../components';
import styles from './SplashScreen.module.css';

export function SplashScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const currentUser = useAuthStore((state) => state.currentUser);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
    const hasAuthPayload =
      params.has('code')
      || params.has('error')
      || params.has('error_code')
      || hashParams.has('access_token')
      || hashParams.has('error')
      || hashParams.has('error_code');

    if (hasAuthPayload) {
      navigate(`/auth/mobile-callback${location.search}${location.hash}`, { replace: true });
      return undefined;
    }

    if (!isReady) {
      return undefined;
    }

    const timeout = setTimeout(() => {
      let nextRoute: string;
      if (!isAuthenticated) {
        nextRoute = '/welcome';
      } else if (currentUser?.onboardingComplete) {
        nextRoute = '/home';
      } else if (!currentUser?.hasSeenSRankPreview) {
        nextRoute = '/onboarding/s-rank-preview';
      } else {
        nextRoute = '/onboarding/profile';
      }

      navigate(nextRoute, { replace: true });
    }, 1800);

    return () => clearTimeout(timeout);
  }, [currentUser?.onboardingComplete, isAuthenticated, isReady, location.hash, location.search, navigate]);

  return (
    <div className={styles.screen}>
      <svg className={styles.bgLines} viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <line x1="195" y1="0" x2="195" y2="844" stroke="#0d0d20" strokeWidth="0.5" />
        <line x1="0" y1="422" x2="390" y2="422" stroke="#0d0d20" strokeWidth="0.5" />
        <circle cx="195" cy="422" r="100" fill="none" stroke="#0d0d20" strokeWidth="0.5" />
        <circle cx="195" cy="422" r="180" fill="none" stroke="#0d0d20" strokeWidth="0.5" />
        <circle cx="195" cy="422" r="260" fill="none" stroke="#0a0a18" strokeWidth="0.5" />
        <line x1="80" y1="140" x2="310" y2="704" stroke="#0d0d1e" strokeWidth="0.5" />
        <line x1="310" y1="140" x2="80" y2="704" stroke="#0d0d1e" strokeWidth="0.5" />
        <polygon points="195,220 270,310 250,430 140,430 120,310" fill="none" stroke="#1a1a30" strokeWidth="0.5" />
      </svg>

      <CornerBrackets color="#00b8ff" />

      <div className={styles.center}>
        <div className={styles.eyeRing}>
          <div className={styles.eyeOuter} />
          <div className={styles.eyeMid} />
          <div className={styles.eyeInner}>
            <span className={styles.eyePupil}>S</span>
          </div>
        </div>
        <div className={styles.title}>System</div>
        <div className={styles.subtitle}>Fitness</div>
        <div className={styles.loadingTrack} />
        <div className={styles.systemId}>HUNTER_SYS v2.0 // INIT</div>
      </div>
    </div>
  );
}
