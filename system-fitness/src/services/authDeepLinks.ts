import { App as CapacitorApp, type URLOpenListenerEvent } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

type NavigateToUrl = (path: string) => void;

export function mapIncomingAuthUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!['com.sysfit.app:', 'sysfit:'].includes(parsed.protocol) || parsed.host !== 'auth'
      || parsed.username || parsed.password) return null;
    const path = parsed.pathname.replace(/^\/(callback|reset-password)$/, '/auth/$1');
    if (path !== '/auth/callback' && path !== '/auth/reset-password') return null;
    return path + parsed.search + parsed.hash;
  } catch {
    return null;
  }
}

export function initAuthDeepLinks(navigate: NavigateToUrl): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let disposed = false;
  let lastUrl: string | null = null;
  let clearLast: ReturnType<typeof setTimeout> | undefined;
  let listener: { remove: () => Promise<void> } | null = null;

  function handleUrl(event: URLOpenListenerEvent | { url: string }) {
    const nextUrl = mapIncomingAuthUrl(event.url);
    if (!nextUrl || disposed || lastUrl === nextUrl) return;
    lastUrl = nextUrl;
    clearTimeout(clearLast);
    clearLast = setTimeout(() => { lastUrl = null; }, 5000);
    void Browser.close().catch(() => {
      // The browser may already be closed on some platforms.
    });
    navigate(nextUrl);
  }

  void CapacitorApp.getLaunchUrl()
    .then((launch) => {
      if (launch?.url) {
        handleUrl({ url: launch.url });
      }
    })
    .catch(() => {
      // Deep links are best-effort; normal browser auth still works.
    });

  void CapacitorApp.addListener('appUrlOpen', handleUrl)
    .then((handle) => {
      if (disposed) void handle.remove();
      else listener = handle;
    })
    .catch(() => {
      // If the native plugin is unavailable, web redirects still work.
    });

  return () => {
    disposed = true;
    clearTimeout(clearLast);
    if (listener) {
      void listener.remove();
    }
  };
}
