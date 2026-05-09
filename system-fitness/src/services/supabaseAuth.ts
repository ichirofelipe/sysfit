import type { AuthChangeEvent, AuthError, User } from '@supabase/supabase-js';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import type { AuthGateway } from '../domain/contracts';
import type { UserProfile } from '../domain/types';
import { buildAuthRedirectUrl, buildEmailAuthRedirectUrl } from '../lib/authRedirects';
import { getSupabaseBrowserClient } from '../lib/supabase';
import { resetLocalCompatibilityState } from './sessionPersistence';
import {
  mapSupabaseMetadataUser,
  readSupabaseUserProfile,
  syncSupabasePlayerCompatibilityState,
} from './supabasePlayerState';

function normalizeAuthError(error: AuthError): Error {
  if (/email not confirmed/i.test(error.message)) {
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

async function resolveAuthenticatedUser(user: User): Promise<UserProfile> {
  try {
    const profile = await readSupabaseUserProfile(user);
    if (profile.onboardingComplete) {
      await syncSupabasePlayerCompatibilityState(user.id);
    } else {
      resetLocalCompatibilityState();
    }
    return profile;
  } catch {
    const fallback = mapSupabaseMetadataUser(user);
    if (!fallback.onboardingComplete) {
      resetLocalCompatibilityState();
    }
    return fallback;
  }
}

export const supabaseAuthGateway: AuthGateway = {
  async signUp(email: string, password: string, name: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: buildEmailAuthRedirectUrl('/auth/callback?next=/auth/login'),
        data: {
          full_name: name.trim(),
          onboarding_complete: false,
        },
      },
    });

    if (error) {
      throw normalizeAuthError(error);
    }
  },

  async resendVerificationEmail(email: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: buildEmailAuthRedirectUrl('/auth/callback?next=/auth/login'),
      },
    });

    if (error) {
      throw normalizeAuthError(error);
    }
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
    const redirectTo = buildAuthRedirectUrl('/auth/callback');

    if (Capacitor.isNativePlatform()) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        throw normalizeAuthError(error);
      }

      if (!data.url) {
        throw new Error('Google sign-in could not start. Please check Supabase Google provider settings.');
      }

      await Browser.open({ url: data.url });
      return;
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      throw normalizeAuthError(error);
    }
  },

  async logOut(): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.signOut();

    if (error) {
      throw normalizeAuthError(error);
    }

    resetLocalCompatibilityState();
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
    const { data } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session) => {
      void (async () => {
        if (!session?.user) {
          resetLocalCompatibilityState();
          callback(null);
          return;
        }

        const user = await resolveAuthenticatedUser(session.user);
        callback(user);
      })();
    });

    return () => data.subscription.unsubscribe();
  },

  async requestPasswordReset(email: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: buildEmailAuthRedirectUrl('/auth/reset-password'),
    });

    if (error) {
      throw normalizeAuthError(error);
    }
  },

  async updatePassword(password: string): Promise<void> {
    const supabase = getSupabaseBrowserClient();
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
