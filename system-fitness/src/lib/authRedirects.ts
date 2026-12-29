import { Capacitor } from '@capacitor/core';

type CallbackPath = '/auth/callback' | '/auth/reset-password';
const nativeOrigin = 'com.sysfit.app://auth';

export function buildAuthRedirectUrl(path: CallbackPath): string {
  // The PKCE verifier belongs to the app or browser that started the flow.
  const origin = Capacitor.isNativePlatform()
    ? import.meta.env.VITE_AUTH_NATIVE_REDIRECT_ORIGIN?.trim() || nativeOrigin
    : window.location.origin;
  return new URL(path, origin).toString();
}

// Continue accepting previously issued HTTPS handoffs. New Android links go straight to the app.
export function buildAppAuthUrl(path: CallbackPath, search = ''): string {
  const origin = import.meta.env.VITE_AUTH_APP_REDIRECT_ORIGIN?.trim()
    || import.meta.env.VITE_AUTH_NATIVE_REDIRECT_ORIGIN?.trim() || nativeOrigin;
  return new URL(path + search, origin).toString();
}

export function callbackProblem(search: string, hash: string): string | undefined {
  for (const params of [new URLSearchParams(search), new URLSearchParams(hash.replace(/^#/, ''))]) {
    const reason = [params.get('error_code'), params.get('error'), params.get('error_description')].join(' ').trim();
    if (/expired|otp_disabled/i.test(reason)) return 'This link has expired or was already used. Request a new email.';
    if (/access_denied|cancel/i.test(reason)) return 'Sign-in was cancelled or denied. Try again or use email.';
    if (reason) return 'The sign-in service rejected this link. Start again in SYSFIT.';
    if (params.has('access_token') || params.has('refresh_token')) {
      return 'This older link cannot sign you in. Try your email and password or request a new code.';
    }
  }
}
