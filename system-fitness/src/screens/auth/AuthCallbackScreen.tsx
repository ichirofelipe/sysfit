import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { getSafeAuthNextPath } from '../../lib/authRedirects';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';

function resolveAuthenticatedPath(
  onboardingComplete: boolean | undefined,
  hasSeenSRankPreview: boolean | undefined,
) {
  if (onboardingComplete) return '/home';
  if (!hasSeenSRankPreview) return '/onboarding/s-rank-preview';
  return '/onboarding/profile';
}

export function AuthCallbackScreen() {
  const location = useLocation();
  const navigate = useNavigate();
  const syncUser = useAuthStore((state) => state.syncUser);
  const setReady = useAuthStore((state) => state.setReady);
  const [message, setMessage] = useState('Finalizing sign-in...');

  useEffect(() => {
    let cancelled = false;

    async function completeAuthCallback() {
      try {
        const searchParams = new URLSearchParams(location.search);
        const code = searchParams.get('code');
        const nextPath = getSafeAuthNextPath(searchParams.get('next'));

        if (code) {
          const supabase = getSupabaseBrowserClient();
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            throw new Error(error.message);
          }
        }

        const user = await services.auth.getCurrentUser();
        if (cancelled) return;

        syncUser(user);
        setReady(true);

        if (user) {
          navigate(resolveAuthenticatedPath(user.onboardingComplete, user.hasSeenSRankPreview), { replace: true });
          return;
        }

        setMessage('Email verified. Please log in to continue.');
        navigate(nextPath === '/home' ? '/auth/login' : nextPath, { replace: true });
      } catch (error) {
        if (cancelled) return;
        setReady(true);
        setMessage(error instanceof Error ? error.message : 'Sign-in link failed. Please try again.');
        navigate('/auth/login', { replace: true, state: { authError: 'Sign-in link failed. Please try again.' } });
      }
    }

    void completeAuthCallback();
    return () => {
      cancelled = true;
    };
  }, [location.search, navigate, setReady, syncUser]);

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: 'var(--color-bg0)',
        color: 'var(--color-text-secondary)',
        fontFamily: 'var(--font-ui)',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <p
          style={{
            color: 'var(--color-accent)',
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          // Auth callback
        </p>
        <p style={{ margin: 0, fontSize: 14 }}>{message}</p>
      </div>
    </div>
  );
}
