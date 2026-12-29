import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const localDemo = import.meta.env.DEV
  && import.meta.env.VITE_LOCAL_DEMO === 'true'
  && /^http:\/\/127\.0\.0\.1:\d+$/.test(import.meta.env.VITE_SUPABASE_URL ?? '');

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

export function readRuntimeConfig(): SupabaseRuntimeConfig {
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  return {
    url: import.meta.env.VITE_SUPABASE_URL?.trim() ?? '',
    // Render's example value was left immediately before the real public key.
    // Remove only that literal prefix for the two supported public key formats.
    anonKey: key.replace(/^your_anon_key(?=eyJ[\w-]+\.[\w-]+\.[\w-]+$|sb_publishable_[\w-]+$)/, ''),
  };
}

export function getSupabaseConfigError(): string | null {
  const { url, anonKey } = readRuntimeConfig();

  if (!url && !anonKey) {
    return 'Missing VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';
  }

  if (!url) {
    return 'Missing VITE_SUPABASE_URL.';
  }

  if (!anonKey) {
    return 'Missing VITE_SUPABASE_ANON_KEY.';
  }

  if (/^your[-_]anon[-_]key/i.test(anonKey)) {
    return 'Replace the VITE_SUPABASE_ANON_KEY placeholder with the project’s public key and rebuild SYSFIT.';
  }

  return null;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfigError() === null;
}

let supabaseClient: SupabaseClient | null = null;

// Keep the SDK's existing project-specific key so upgrades preserve signed-in users.
export function sessionStorageKey(): string {
  return 'sb-' + new URL(readRuntimeConfig().url).hostname.split('.')[0] + '-auth-token';
}

export function getSupabaseBrowserClient(): SupabaseClient {
  if (supabaseClient) {
    return supabaseClient;
  }

  const configError = getSupabaseConfigError();
  if (configError) {
    throw new Error(
      `${configError} Create a system-fitness/.env.local file with your Supabase project values before starting the app.`,
    );
  }

  const { url, anonKey } = readRuntimeConfig();
  supabaseClient = createClient(url, anonKey, {
    auth: {
      storageKey: sessionStorageKey(),
      persistSession: true,
      autoRefreshToken: true,
      // React Router handles both web and Capacitor callbacks, including recovery.
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });

  return supabaseClient;
}
