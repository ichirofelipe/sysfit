import type { AuthChangeEvent, AuthError, User } from '@supabase/supabase-js';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import type { AuthGateway } from '../domain/contracts';
import type { UserProfile } from '../domain/types';
import { buildAuthRedirectUrl } from '../lib/authRedirects';
import { getSupabaseBrowserClient, readRuntimeConfig, sessionStorageKey } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { resetLocalCompatibilityState } from './sessionPersistence';
import {
  readSupabaseUserProfile,
  syncSupabasePlayerCompatibilityState,
} from './supabasePlayerState';

function normalizeAuthError(error: AuthError): Error {
  if (/failed to fetch|network request failed|load failed/i.test(error.message)) {
    return new Error('Could not reach the sign-in service. Check your connection or contact the app administrator.');
  }
  if (error.code === 'over_email_send_rate_limit' || /email rate limit/i.test(error.message)) {
    return new Error('The email service has reached its sending limit. Wait before requesting another email.');
  }
  if (error.status === 429 || error.code === 'over_request_rate_limit') {
    return new Error('Too many attempts. Please wait before trying again.');
  }
  if (error.code === 'email_address_not_authorized') {
    return new Error('The email service cannot send to this address yet. Contact SYSFIT support.');
  }
  if (error.code === 'otp_expired' || /token has expired|invalid otp/i.test(error.message)) {
    return new Error('That code is invalid or expired. Use the newest email or request another.');
  }
  if (/error sending|smtp/i.test(error.message)) {
    return new Error('The provider could not send the email. Please try again later or contact SYSFIT support.');
  }
  if (error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message)) {
    return new Error('Please verify your email before logging in.');
  }

  if (/invalid login credentials/i.test(error.message)) {
    return new Error('Incorrect email or password.');
  }

  if (/user already registered/i.test(error.message)) {
    return new Error('An account with this email already exists.');
  }

  return new Error(error.message);
}

let logoutGeneration = 0;
let deviceLogout: Promise<void> | undefined;

async function resolveAuthenticatedUser(user: User): Promise<UserProfile> {
  const generation = logoutGeneration;
  const profile = await readSupabaseUserProfile(user);
  if (generation !== logoutGeneration) throw new Error('Session ended.');
  if (profile.onboardingComplete) {
    await syncSupabasePlayerCompatibilityState(user.id);
  } else {
    resetLocalCompatibilityState();
  }
  if (generation !== logoutGeneration) throw new Error('Session ended.');
  return profile;
}

async function signOutDevice() {
  const auth = getSupabaseBrowserClient().auth;
  const owner = useAuthStore.getState().currentUser?.id;
  const key = sessionStorageKey();
  let previous: string | null = null;
  try { previous = localStorage.getItem(key); } catch { /* SDK may use in-memory storage. */ }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>(resolve => {
    timer = setTimeout(() => resolve(null), 6000);
  });
  const signOut = () => auth.signOut({ scope: 'local' }).then(({error}) => !error, () => false);
  try {
    const confirmed = await Promise.race([signOut(), timeout]);
    if (!confirmed) {
      // The SDK can return a network error before removing its persisted session.
      // Never clear another sign-in that replaced this one during the request.
      const stored = localStorage.getItem(key);
      if (stored && stored !== previous) {
        const current = JSON.parse(stored);
        if (!previous || !owner || current.user?.id !== owner) {
          throw new Error('Account changed. Please retry logout.');
        }
      }
      localStorage.removeItem(key);
      localStorage.removeItem(key + '-code-verifier');
      localStorage.removeItem(key + '-user');
      if (localStorage.getItem(key)) throw new Error('Could not clear this device’s session.');
      try { sessionStorage.setItem('sysfit:local-logout', '1'); } catch { /* optional notice */ }
      // With empty storage this only broadcasts SIGNED_OUT. If the SDK lock
      // itself is stuck, discard the old client before accepting a new login.
      if (confirmed === null || !await Promise.race([signOut(), timeout])) {
        window.location.replace('/welcome');
      }
    }
    const current = useAuthStore.getState().currentUser;
    if (current && current.id !== owner) return;
    logoutGeneration++;
    resetLocalCompatibilityState();
    useAuthStore.getState().clearUser();
  } finally {
    clearTimeout(timer);
  }
}

export const supabaseAuthGateway: AuthGateway = {
  async signUp(email: string, password: string, name: string): Promise<UserProfile | void> {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: buildAuthRedirectUrl('/auth/callback'),
        data: {
          full_name: name.trim(),
          onboarding_complete: false,
        },
      },
    });

    if (error) {
      throw normalizeAuthError(error);
    }
    if (data.session?.user) return resolveAuthenticatedUser(data.session.user);
  },

  async resendVerificationEmail(email: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: buildAuthRedirectUrl('/auth/callback'),
      },
    });

    if (error) {
      throw normalizeAuthError(error);
    }
  },

  async verifyEmailCode(email, token, purpose) {
    const { data, error } = await getSupabaseBrowserClient().auth.verifyOtp({
      email: email.trim(), token: token.trim(), type: purpose === 'recovery' ? 'recovery' : 'email',
    });
    if (error) throw normalizeAuthError(error);
    if (!data.session?.user) throw new Error('Could not verify this code. Please request a new one.');
    return data.session.user.id;
  },

  async logIn(email: string, password: string): Promise<UserProfile> {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      throw normalizeAuthError(error);
    }

    if (!data.user) {
      throw new Error('Authentication succeeded but no user was returned.');
    }

    return resolveAuthenticatedUser(data.user);
  },

  async signInWithGoogle(): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    // OAuth URL generation alone succeeds even for disabled providers.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const { url, anonKey } = readRuntimeConfig();
    let response: Response;
    let enabled: boolean | undefined;
    try {
      response = await fetch(new URL('/auth/v1/settings', url), {
        headers: { apikey: anonKey },
        signal: controller.signal, cache: 'no-store',
      });
      if (response.ok) enabled = (await response.json()).external?.google;
    } catch {
      throw new Error('Could not reach Google sign-in. Check your connection and try again.');
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('SYSFIT’s sign-in configuration was rejected. Please contact support.');
    }
    if (response.status === 429) throw new Error('Too many attempts. Please wait before trying again.');
    if (!response.ok) throw new Error('The sign-in service is temporarily unavailable. Please try again later.');
    if (enabled === false) {
      throw new Error('Google sign-in is currently disabled for SYSFIT. Use email or contact support.');
    }
    const native = Capacitor.isNativePlatform();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: buildAuthRedirectUrl('/auth/callback'),
        skipBrowserRedirect: native,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw normalizeAuthError(error);
    if (!data.url) throw new Error('Google sign-in could not start. Please try again.');
    if (native) await Browser.open({ url: data.url });
  },

  async logOut(scope = 'local'): Promise<void> {
    if (scope === 'local') {
      deviceLogout ??= signOutDevice().finally(() => { deviceLogout = undefined; });
      return deviceLogout;
    }
    const { error } = await getSupabaseBrowserClient().auth.signOut({ scope });
    if (error) throw normalizeAuthError(error);
    logoutGeneration++;
    resetLocalCompatibilityState();
    useAuthStore.getState().clearUser();
  },

  async getCurrentUser(): Promise<UserProfile | null> {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      throw normalizeAuthError(error);
    }

    if (!data.session?.user) {
      resetLocalCompatibilityState();
      return null;
    }

    return resolveAuthenticatedUser(data.session.user);
  },

  onAuthStateChange(callback: (user: UserProfile | null) => void): () => void {
    const supabase = getSupabaseBrowserClient();
    let version = 0;
    const { data } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session) => {
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      const request = ++version;
      if (!session?.user) {
        logoutGeneration++;
        callback(null);
        return;
      }
      const generation = logoutGeneration;
      // Leave the auth callback before starting any database work.
      setTimeout(() => {
        if (request !== version || generation !== logoutGeneration) return;
        resolveAuthenticatedUser(session.user)
          .then(user => { if (version === request) callback(user); })
          .catch(() => { if (version === request) callback(null); });
      }, 0);
    });

    return () => { version++; data.subscription.unsubscribe(); };
  },

  async requestPasswordReset(email: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: buildAuthRedirectUrl('/auth/reset-password'),
    });

    if (error) {
      throw normalizeAuthError(error);
    }
  },

  async updatePassword(password: string, recoveryId: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    if (!recoveryId || data.session?.user.id !== recoveryId) {
      throw new Error('Your recovery session changed. Request a new password reset.');
    }
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      throw normalizeAuthError(error);
    }
  },

  async markOnboardingComplete(): Promise<UserProfile> {
    const supabase = getSupabaseBrowserClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError) {
      throw normalizeAuthError(userError);
    }

    if (!userData.user) {
      throw new Error('No authenticated user found.');
    }

    const nowIso = new Date().toISOString();
    const { error: profileError } = await supabase
      .from('profiles')
      .update({ onboarding_completed_at: nowIso })
      .eq('id', userData.user.id)
      .select('id')
      .single();

    if (profileError) {
      throw new Error(profileError.message);
    }

    const { data, error } = await supabase.auth.updateUser({
      data: {
        ...userData.user.user_metadata,
        onboarding_complete: true,
      },
    });

    if (error) {
      throw normalizeAuthError(error);
    }

    if (!data.user) {
      throw new Error('Onboarding update completed but no user was returned.');
    }

    return resolveAuthenticatedUser(data.user);
  },
};
