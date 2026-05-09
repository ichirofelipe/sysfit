import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { getSupabaseConfigError } from '../lib/supabase';
import { services } from '../services';
import { initAuthDeepLinks } from '../services/authDeepLinks';
import { resetLocalCompatibilityState } from '../services/sessionPersistence';
import { syncSupabasePlayerCompatibilityState } from '../services/supabasePlayerState';
import { useAuthStore } from '../stores/useAuthStore';
import { useSessionStore } from '../stores/useSessionStore';

export function App() {
  const supabaseConfigError = getSupabaseConfigError();
  const syncUser = useAuthStore((state) => state.syncUser);
  const setReady = useAuthStore((state) => state.setReady);
  const syncRememberedFocusFromStorage = useSessionStore((state) => state.syncRememberedFocusFromStorage);

  useEffect(() => initAuthDeepLinks((url) => {
    void router.navigate(url);
  }), []);

  useEffect(() => {
    if (supabaseConfigError) {
      return undefined;
    }

    let cancelled = false;

    setReady(false);

    services.auth.getCurrentUser()
      .then(async (user) => {
        if (cancelled) return;
        try {
          if (user) {
            await syncSupabasePlayerCompatibilityState(user.id);
            syncRememberedFocusFromStorage();
          } else {
            resetLocalCompatibilityState();
            syncRememberedFocusFromStorage();
          }
        } catch {
          if (!user) {
            resetLocalCompatibilityState();
            syncRememberedFocusFromStorage();
          }
        }
        syncUser(user);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        resetLocalCompatibilityState();
        syncRememberedFocusFromStorage();
        syncUser(null);
        setReady(true);
      });

    const unsubscribe = services.auth.onAuthStateChange((user) => {
      if (cancelled) return;
      const finalize = () => {
        syncUser(user);
        setReady(true);
      };

      if (user) {
        void syncSupabasePlayerCompatibilityState(user.id)
          .then(() => {
            syncRememberedFocusFromStorage();
            finalize();
          })
          .catch(() => {
            finalize();
          });
        return;
      }

      resetLocalCompatibilityState();
      syncRememberedFocusFromStorage();
      finalize();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [setReady, supabaseConfigError, syncUser]);

  if (supabaseConfigError) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--color-bg0)',
          color: 'var(--color-text-primary)',
          padding: 24,
        }}
      >
        <div
          style={{
            width: 'min(100%, 560px)',
            border: '0.5px solid var(--color-b1)',
            background: 'linear-gradient(165deg, var(--color-bg3), var(--color-bg1))',
            borderRadius: 12,
            padding: 24,
            boxShadow: '0 0 32px rgba(0, 184, 255, 0.08)',
          }}
        >
          <p
            style={{
              fontSize: 10,
              color: 'var(--color-accent)',
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              marginBottom: 8,
            }}
          >
            // Supabase setup required
          </p>
          <h1
            style={{
              fontSize: 24,
              lineHeight: 1.1,
              fontFamily: 'var(--font-ui)',
              marginBottom: 10,
            }}
          >
            Sysfit needs Supabase configuration before boot
          </h1>
          <p
            style={{
              fontSize: 13,
              color: 'var(--color-text-secondary)',
              lineHeight: 1.7,
              marginBottom: 14,
            }}
          >
            {supabaseConfigError} This rollout is now cloud-first, so the app should not continue silently without a real
            Supabase project connection.
          </p>
          <div
            style={{
              border: '0.5px solid rgba(0, 184, 255, 0.22)',
              background: 'rgba(0, 184, 255, 0.06)',
              borderRadius: 10,
              padding: 14,
              marginBottom: 14,
            }}
          >
            <p style={{ fontSize: 10, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', marginBottom: 6 }}>
              Expected file
            </p>
            <p style={{ fontSize: 12, color: 'var(--color-text-primary)', fontFamily: 'var(--font-mono)' }}>
              system-fitness/.env.local
            </p>
          </div>
          <pre
            style={{
              margin: 0,
              padding: 14,
              borderRadius: 10,
              border: '0.5px solid var(--color-b1)',
              background: 'rgba(2, 5, 9, 0.75)',
              color: 'var(--color-text-secondary)',
              fontSize: 12,
              lineHeight: 1.7,
              overflowX: 'auto',
            }}
          >
{`VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key`}
          </pre>
        </div>
      </div>
    );
  }

  return <RouterProvider router={router} />;
}
