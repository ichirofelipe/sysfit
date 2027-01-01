import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSessionStore } from '../stores/useSessionStore';
import { useAuthStore } from '../stores/useAuthStore';
import { readPendingCalibration, readProgression } from '../services/sessionPersistence';
import { computeSocialUnlocks } from '../lib/formulas';
import { useDemoSkills } from '../lib/demoHunter';

function resolveAuthenticatedPath(
  onboardingComplete: boolean | undefined,
  hasSeenSRankPreview: boolean | undefined,
) {
  if (onboardingComplete) return '/feed';
  if (!hasSeenSRankPreview) return '/onboarding/s-rank-preview';
  return '/onboarding/profile';
}

function AuthPendingScreen() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--color-bg0)',
        color: 'var(--color-text-secondary)',
        fontFamily: 'var(--font-ui)',
        letterSpacing: '0.04em',
      }}
    >
      Syncing hunter session...
    </div>
  );
}

export function PublicOnlyGate() {
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const onboardingComplete = useAuthStore((state) => state.currentUser?.onboardingComplete);
  const hasSeenSRankPreview = useAuthStore((state) => state.currentUser?.hasSeenSRankPreview);

  if (!isReady) {
    return <AuthPendingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to={resolveAuthenticatedPath(onboardingComplete, hasSeenSRankPreview)} replace />;
  }

  return <Outlet />;
}

export function RequireAuthGate() {
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isReady) {
    return <AuthPendingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace />;
  }

  return <Outlet />;
}

export function DemoSkillsGate() {
  return useDemoSkills() ? <Outlet /> : <Navigate to="/profile" replace />;
}

export function RequireCompletedOnboardingGate() {
  const { pathname } = useLocation();
  const pendingSave = useSessionStore(s=>s.sessionV3?.phase==='summary' ? s.sessionV3.missionId : undefined);
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const onboardingComplete = useAuthStore((state) => state.currentUser?.onboardingComplete);
  const hasSeenSRankPreview = useAuthStore((state) => state.currentUser?.hasSeenSRankPreview);

  if (!isReady) {
    return <AuthPendingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace />;
  }

  if (!onboardingComplete) {
    return <Navigate to={hasSeenSRankPreview ? '/onboarding/profile' : '/onboarding/s-rank-preview'} replace />;
  }

  const reviewing = pathname === '/session/complete' || (pendingSave && pathname === '/session/'+pendingSave);
  if (!reviewing && readPendingCalibration() && (/^\/(missions\/|session\/|exam\/(intro|active))/.test(pathname))) {
    return <Navigate to="/recalibration" replace />;
  }
  if (pathname.startsWith('/social/') && pathname!=='/social/share' && pathname!=='/social/feed' && !pathname.startsWith('/social/hunter/')) {
    const unlocks = computeSocialUnlocks(readProgression().rank);
    if (!unlocks.canJoinClan ||
        (pathname === '/social/clan/create' && !unlocks.canCreateClan) ||
        ((pathname.endsWith('/wars') || pathname === '/social/leaderboard') && !unlocks.canAccessLeaderboard) ||
        ((pathname === '/social/hall-of-fame') && !unlocks.canAccessHallOfFame)) {
      return <Navigate to="/home" replace />;
    }
  }
  return <Outlet />;
}
