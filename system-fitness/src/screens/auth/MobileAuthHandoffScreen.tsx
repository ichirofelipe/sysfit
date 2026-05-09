import { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { buildAppAuthUrl, getSafeAuthNextPath } from '../../lib/authRedirects';

function getSafeTargetPath(value: string | null): string {
  if (value === '/auth/callback' || value === '/auth/reset-password') {
    return value;
  }
  return '/auth/callback';
}

export function MobileAuthHandoffScreen() {
  const location = useLocation();
  const navigate = useNavigate();

  const { appUrl, fallbackUrl } = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const target = getSafeTargetPath(params.get('target'));
    const next = getSafeAuthNextPath(params.get('next'));

    params.delete('target');
    if (target !== '/auth/callback') {
      params.delete('next');
    } else {
      params.set('next', next);
    }

    const search = params.toString() ? `?${params.toString()}` : '';
    return {
      appUrl: buildAppAuthUrl(target, search, location.hash),
      fallbackUrl: `${target}${search}${location.hash}`,
    };
  }, [location.hash, location.search]);

  useEffect(() => {
    window.location.replace(appUrl);

    const fallbackTimer = window.setTimeout(() => {
      navigate(fallbackUrl, { replace: true });
    }, 3000);

    return () => window.clearTimeout(fallbackTimer);
  }, [appUrl, fallbackUrl, navigate]);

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
      <div style={{ textAlign: 'center', maxWidth: 320 }}>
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
          // Opening SysFit
        </p>
        <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.6 }}>
          Your email is confirmed. If the app does not open automatically, tap the button below.
        </p>
        <a
          href={appUrl}
          style={{
            display: 'inline-block',
            padding: '12px 18px',
            borderRadius: 8,
            border: '1px solid var(--color-accent)',
            color: 'var(--color-accent)',
            textDecoration: 'none',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          Open SysFit App
        </a>
      </div>
    </div>
  );
}
