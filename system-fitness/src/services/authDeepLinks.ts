import { App as CapacitorApp, type URLOpenListenerEvent } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

type NavigateToUrl = (path: string) => void;

function mapIncomingAuthUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const isNativeAuthScheme = parsed.protocol === 'com.sysfit.app:' || parsed.protocol === 'sysfit:';
    const isAuthHost = parsed.host === 'auth';

    if (!isNativeAuthScheme && !parsed.pathname.startsWith('/auth/')) {
      return null;
    }

    let pathname = parsed.pathname || '/auth/callback';
    if (isNativeAuthScheme && isAuthHost && pathname === '/callback') {
      pathname = '/auth/callback';
    }

    return `${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function initAuthDeepLinks(navigate: NavigateToUrl): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let disposed = false;
  let listener: { remove: () => Promise<void> } | null = null;

  function handleUrl(event: URLOpenListenerEvent | { url: string }) {
    const nextUrl = mapIncomingAuthUrl(event.url);
    if (!nextUrl || disposed) return;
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
      listener = handle;
    })
    .catch(() => {
      // If the native plugin is unavailable, web redirects still work.
    });

  return () => {
    disposed = true;
    if (listener) {
      void listener.remove();
    }
  };
}
