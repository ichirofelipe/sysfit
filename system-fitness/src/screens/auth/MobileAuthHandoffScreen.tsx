import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { buildAppAuthUrl, getSafeAuthNextPath } from '../../lib/authRedirects';

function getSafeTargetPath(value: string | null): string {
  if (value === '/auth/callback' || value === '/auth/reset-password') {
    return value;
  }
  return '/auth/callback';
}

function buildAndroidIntentUrl(appUrl: string): string {
  try {
    const parsed = new URL(appUrl);
    const scheme = parsed.protocol.replace(':', '');
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${scheme};package=com.sysfit.app;end`;
  } catch {
    return appUrl;
  }
}

export function MobileAuthHandoffScreen() {
  const location = useLocation();

  const { appUrl, intentUrl, authError, authErrorDescription } = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const error = params.get('error') ?? params.get('error_code');
    const errorDescription = params.get('error_description');
    const target = getSafeTargetPath(params.get('target'));
    const next = getSafeAuthNextPath(params.get('next'));

    params.delete('target');
    if (target !== '/auth/callback') {
      params.delete('next');
    } else {
      params.set('next', next);
    }

    const search = params.toString() ? `?${params.toString()}` : '';
    const nextAppUrl = buildAppAuthUrl(target, search, location.hash);
    return {
      appUrl: nextAppUrl,
      intentUrl: buildAndroidIntentUrl(nextAppUrl),
      authError: error,
      authErrorDescription: errorDescription,
    };
  }, [location.hash, location.search]);

  useEffect(() => {
    if (authError) return;
    window.location.href = intentUrl;
  }, [authError, intentUrl]);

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
          {authError ? '// Confirmation blocked' : '// Opening SysFit'}
        </p>
        {authError ? (
          <>
            <p style={{ margin: '0 0 10px', fontSize: 14, lineHeight: 1.6, color: '#ff6b8a' }}>
              Supabase rejected this confirmation link.
            </p>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6 }}>
              {authErrorDescription || authError}
            </p>
            <p style={{ margin: '14px 0 0', fontSize: 11, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
              Generate a fresh verification email from the signup screen. Confirmation links can expire or fail after they are used once.
            </p>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.6 }}>
              Your email is confirmed. If the app does not open automatically, tap the button below.
            </p>
            <a
              href={intentUrl}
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
            <p style={{ margin: '14px 0 0', fontSize: 11, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
              If nothing happens, make sure the latest SysFit Android build is installed on this device.
            </p>
            <a
              href={appUrl}
              style={{
                display: 'inline-block',
                marginTop: 12,
                color: 'var(--color-text-muted)',
                fontSize: 11,
                textDecoration: 'underline',
              }}
            >
              Try direct app link
            </a>
          </>
        )}
      </div>
    </div>
  );
}
