import { Capacitor } from '@capacitor/core';

const DEFAULT_NATIVE_REDIRECT_ORIGIN = 'com.sysfit.app://auth';

function cleanOrigin(value: string | undefined): string {
  return value?.trim().replace(/\/+$/, '') ?? '';
}

function readConfiguredOrigin(): string {
  const sharedOrigin = cleanOrigin(import.meta.env.VITE_AUTH_REDIRECT_ORIGIN);
  const webOrigin = cleanOrigin(import.meta.env.VITE_AUTH_WEB_REDIRECT_ORIGIN) || sharedOrigin;
  const nativeOrigin =
    cleanOrigin(import.meta.env.VITE_AUTH_NATIVE_REDIRECT_ORIGIN)
    || DEFAULT_NATIVE_REDIRECT_ORIGIN;

  if (Capacitor.isNativePlatform()) {
    return nativeOrigin;
  }

  return webOrigin || window.location.origin;
}

function readEmailRedirectOrigin(): string {
  return (
    cleanOrigin(import.meta.env.VITE_AUTH_EMAIL_REDIRECT_ORIGIN)
    || cleanOrigin(import.meta.env.VITE_AUTH_WEB_REDIRECT_ORIGIN)
    || cleanOrigin(import.meta.env.VITE_AUTH_REDIRECT_ORIGIN)
    || window.location.origin
  );
}

function readAppRedirectOrigin(): string {
  return (
    cleanOrigin(import.meta.env.VITE_AUTH_APP_REDIRECT_ORIGIN)
    || cleanOrigin(import.meta.env.VITE_AUTH_NATIVE_REDIRECT_ORIGIN)
    || DEFAULT_NATIVE_REDIRECT_ORIGIN
  );
}

export function buildAuthRedirectUrl(path: string): string {
  return new URL(path, readConfiguredOrigin()).toString();
}

export function buildEmailAuthRedirectUrl(path: string): string {
  return new URL(path, readEmailRedirectOrigin()).toString();
}

export function buildEmailAuthHandoffUrl(targetPath: string, nextPath?: string): string {
  const params = new URLSearchParams({ target: targetPath });
  if (nextPath) params.set('next', nextPath);
  return buildEmailAuthRedirectUrl(`/auth/mobile-callback?${params.toString()}`);
}

export function buildAppAuthUrl(targetPath: string, search = '', hash = ''): string {
  return new URL(`${targetPath}${search}${hash}`, readAppRedirectOrigin()).toString();
}

export function getSafeAuthNextPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/home';
  }
  return value;
}
