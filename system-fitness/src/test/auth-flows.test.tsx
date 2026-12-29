import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabaseAuthGateway as auth } from '../services/supabaseAuth';
import { completeCallback } from '../services/authCallback';
import { initAuthDeepLinks, mapIncomingAuthUrl } from '../services/authDeepLinks';
import { getSupabaseBrowserClient, getSupabaseConfigError, readRuntimeConfig } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { AuthCallbackScreen } from '../screens/auth/AuthCallbackScreen';
import { SignupScreen } from '../screens/auth/SignupScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { VerifyEmailScreen } from '../screens/auth/VerifyEmailScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';

const bridge = vi.hoisted(() => ({ launch: vi.fn(), listen: vi.fn() }));
vi.mock('@capacitor/app', () => ({ App: { getLaunchUrl: bridge.launch, addListener: bridge.listen } }));
vi.mock('@capacitor/browser', () => ({ Browser: { open: vi.fn(), close: vi.fn(async () => {}) } }));
vi.mock('../services/supabasePlayerState', () => ({
  readSupabaseUserProfile: vi.fn(async user => ({ id: user.id, name: 'Hunter', onboardingComplete: false })),
  syncSupabasePlayerCompatibilityState: vi.fn(),
}));
vi.mock('../services', () => ({ services: { auth } }));

const address = 'hunter@example.test';
const token = { access_token: 'sample', refresh_token: 'sample', expires_in: 3600, token_type: 'bearer', user: { id: 'one', email: address } };
const calls: { url: URL; body: Record<string,string> }[] = [];
let google = true;
let failure: {code: string; msg: string} | undefined;
const native = 'com.sysfit.app://auth/auth/';
beforeEach(() => {
  google = true;
  failure = undefined;
  calls.length = 0;
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test');
  vi.stubEnv('VITE_AUTH_NATIVE_REDIRECT_ORIGIN', 'com.sysfit.app://auth');
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    expect(url.hostname).toBe('test.supabase.co');
    calls.push({ url, body: JSON.parse(String(init?.body || '{}')) });
    if (failure) return Response.json(failure, { status: 400, headers: { 'x-supabase-api-version': '2024-01-01' } });
    if (url.pathname.endsWith('/settings')) return Response.json({ external: { google } });
    if (url.pathname.endsWith('/signup')) return Response.json(token.user);
    if (/\/(verify|token)$/.test(url.pathname)) return Response.json(token);
    return Response.json({});
  }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  useAuthStore.getState().clearUser();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('deduplicates logout and signs out only this device, preserving its owner-scoped workout',async()=>{
  const hunter=await auth.logIn(address,'secret');
  useAuthStore.getState().setUser(hunter);
  localStorage.setItem('sysfit:workout:v1:one','pending');
  await Promise.all([auth.logOut(),auth.logOut()]);
  const requests=calls.filter(({url})=>url.pathname.endsWith('/logout'));
  expect(requests).toHaveLength(1);
  expect(requests[0].url.searchParams.get('scope')).toBe('local');
  expect(await auth.getCurrentUser()).toBeNull();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(localStorage.getItem('sysfit:workout:v1:one')).toBe('pending');
  expect(sessionStorage.getItem('sysfit:local-logout')).toBeNull();
});

it('clears the project session and notifies the app even when remote logout fails',async()=>{
  const hunter=await auth.logIn(address,'secret');
  useAuthStore.getState().setUser(hunter);
  const changed=vi.fn();
  const stop=auth.onAuthStateChange(changed);
  const key='sb-test-auth-token';
  expect(localStorage.getItem(key)).toBeTruthy();
  localStorage.setItem(key+'-code-verifier','pending-code');
  localStorage.setItem('sb-another-auth-token','unrelated');
  failure={code:'unexpected_failure',msg:'Sign out temporarily unavailable'};
  try {
    await auth.logOut();
    expect(changed).toHaveBeenCalledWith(null);
    expect(await auth.getCurrentUser()).toBeNull();
    expect(localStorage.getItem(key+'-code-verifier')).toBeNull();
    expect(localStorage.getItem('sb-another-auth-token')).toBe('unrelated');
    expect(sessionStorage.getItem('sysfit:local-logout')).toBe('1');
    expect(useAuthStore.getState().currentUser).toBeNull();
  } finally { stop(); }
});

it('drops a stalled session within six seconds and leaves the blocked SDK client',async()=>{
  const hunter=await auth.logIn(address,'secret');
  useAuthStore.getState().setUser(hunter);
  const reload=vi.fn();
  vi.spyOn(getSupabaseBrowserClient().auth,'signOut').mockImplementationOnce(()=>new Promise(()=>{}));
  vi.useFakeTimers();
  try {
    vi.stubGlobal('window',{location:{replace:reload}});
    const done=auth.logOut();
    await vi.advanceTimersByTimeAsync(6000);
    await done;
    expect(reload).toHaveBeenCalledWith('/welcome');
    expect(localStorage.getItem('sb-test-auth-token')).toBeNull();
    expect(useAuthStore.getState().currentUser).toBeNull();
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('does not clear a different account when the old logout request fails',async()=>{
  const hunter=await auth.logIn(address,'secret');
  useAuthStore.getState().setUser(hunter);
  vi.spyOn(getSupabaseBrowserClient().auth,'signOut').mockImplementationOnce(async()=>{
    localStorage.setItem('sb-test-auth-token',JSON.stringify({user:{id:'second'}}));
    throw new Error('Offline');
  });
  await expect(auth.logOut()).rejects.toThrow('Account changed');
  expect(localStorage.getItem('sb-test-auth-token')).toContain('second');
});

it('keeps global sign-out for the password recovery flow',async()=>{
  await auth.logIn(address,'secret');
  await auth.logOut('global');
  expect(calls.at(-1)?.url.searchParams.get('scope')).toBe('global');
  expect(await auth.getCurrentUser()).toBeNull();
});

it('runs signup through the real SDK, waits for confirmation and accepts an independent email code', async () => {
  render(<MemoryRouter initialEntries={['/auth/signup']}><Routes>
    <Route path="/auth/signup" element={<SignupScreen/>}/>
    <Route path="/auth/verify" element={<VerifyEmailScreen/>}/>
    <Route path="/onboarding/s-rank-preview" element={<p>Start onboarding</p>}/>
  </Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Hunter name'), { target: { value: 'New Hunter' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: address } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'testpass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send verification email' }));
  expect(await screen.findByLabelText('Email code')).toBeInTheDocument();
  expect(calls[0].url.searchParams.get('redirect_to')).toBe(native+'callback');
  expect(calls[0].body.code_challenge).toBeTruthy();
  expect(screen.getByRole('button', { name: /Resend in/ })).toBeDisabled();
  expect(screen.getByLabelText('Email')).toHaveValue(address);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  fireEvent.change(screen.getByLabelText('Email code'), { target: { value: '012 345' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify code' }));
  expect(await screen.findByText('Start onboarding')).toBeInTheDocument();
  expect(calls.at(-1)?.body).toMatchObject({ email: address, token: '012345', type: 'email' });
});

it('uses the initiating web origin for signup, resend and password reset', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  await auth.signUp(address, 'secret', 'Hunter');
  await auth.resendVerificationEmail(address);
  await auth.requestPasswordReset(address);
  expect(calls.map(c => c.url.searchParams.get('redirect_to'))).toEqual(
    ['callback','callback','reset-password'].map(p => window.location.origin+'/auth/'+p));
});

it.each(['eyJexample.payload.signature','sb_publishable_example'])('uses the same public key for browser Google settings and the SDK with %s', async key => {
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', ' your_anon_key'+key+' ');
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  const oauth = vi.spyOn(getSupabaseBrowserClient().auth, 'signInWithOAuth')
    .mockResolvedValue({data:{provider:'google',url:'https://test.supabase.co/auth/v1/authorize'},error:null});
  await auth.signInWithGoogle();
  expect(readRuntimeConfig().anonKey).toBe(key);
  expect(fetch).toHaveBeenCalledWith(new URL('https://test.supabase.co/auth/v1/settings'),
    expect.objectContaining({headers:{apikey:key}}));
  expect(oauth).toHaveBeenCalledWith({provider:'google',options:{
    redirectTo:window.location.origin+'/auth/callback',skipBrowserRedirect:false,queryParams:{prompt:'select_account'},
  }});
  expect(Browser.open).not.toHaveBeenCalled();
});

it('detects a leftover example key and leaves unrelated keys unchanged',()=>{
  vi.stubEnv('VITE_SUPABASE_ANON_KEY','your_anon_key');
  expect(getSupabaseConfigError()).toMatch(/placeholder/);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY','your_anon_keyinvalid');
  expect(getSupabaseConfigError()).toMatch(/placeholder/);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY','sb_publishable_your_anon_key');
  expect(readRuntimeConfig().anonKey).toBe('sb_publishable_your_anon_key');
});

it.each([401,403])('reports a rejected site configuration for HTTP %i and allows retry',async status=>{
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null,{status}));
  render(<MemoryRouter><LoginScreen/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button',{name:/Continue with Google/}));
  expect(await screen.findByRole('alert')).toHaveTextContent('configuration was rejected');
  expect(screen.getByRole('button',{name:/Continue with Google/})).toBeEnabled();
});

it('does not launch a disabled Google provider and releases the login buttons', async () => {
  google = false;
  render(<MemoryRouter><LoginScreen/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('disabled');
  expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeEnabled();
  expect(Browser.open).not.toHaveBeenCalled();
});

it('uses a native Google PKCE URL and redeems a duplicate callback only once', async () => {
  await auth.signInWithGoogle();
  const target = new URL(vi.mocked(Browser.open).mock.calls[0][0].url);
  expect(target.searchParams.get('redirect_to')).toBe(native+'callback');
  expect(target.searchParams.get('provider')).toBe('google');
  expect(target.searchParams.get('code_challenge')).toBeTruthy();
  render(<StrictMode><MemoryRouter initialEntries={['/auth/callback?code=once']}><Routes>
    <Route path="/auth/callback" element={<AuthCallbackScreen/>}/>
    <Route path="/onboarding/s-rank-preview" element={<p>Start onboarding</p>}/>
  </Routes></MemoryRouter></StrictMode>);
  expect(await screen.findByText('Start onboarding')).toBeInTheDocument();
  expect(calls.filter(c=>c.url.pathname.endsWith('/token'))).toHaveLength(1);
  expect(calls.at(-1)?.body.auth_code).toBe('once');
});

it('redeems a recovery link with its stored verifier and preserves recovery intent', async () => {
  await auth.requestPasswordReset(address);
  expect(calls[0].url.searchParams.get('redirect_to')).toBe(native+'reset-password');
  expect(await completeCallback('?code=reset', '')).toEqual({id:'one', recovery:true});
  expect(calls.at(-1)?.body.code_verifier).toBeTruthy();
  await expect(completeCallback('?code=reset', '')).rejects.toThrow(/latest link/);
  expect(await auth.verifyEmailCode(address,'00112233','recovery')).toBe('one');
  expect(calls.at(-1)?.body.type).toBe('recovery');
});

it('blocks unrelated sessions from a stale password form', async () => {
  await auth.verifyEmailCode(address,'00112233','recovery');
  await expect(auth.updatePassword('newpass','other')).rejects.toThrow(/session changed/);
  render(<MemoryRouter initialEntries={[{ pathname:'/auth/new-password', state:{ recoveryId:'other' }}]}><ResetPasswordScreen/></MemoryRouter>);
  expect(await screen.findByText('Request a new link')).toBeInTheDocument();
  expect(screen.getByLabelText('New password')).toBeDisabled();
});

it('does not treat missing codes, cancelled auth, expired links or URL tokens as success', async () => {
  await expect(completeCallback('', '')).rejects.toThrow(/no sign-in code/);
  await expect(completeCallback('?code=x&error=access_denied', '')).rejects.toThrow(/cancelled/);
  await expect(completeCallback('', '#error=access_denied&error_code=otp_expired')).rejects.toThrow(/expired/);
  await expect(completeCallback('', '#access_token=unused')).rejects.toThrow(/older link/);
  expect(calls).toHaveLength(0);
});

it('only handles registered auth paths and removes listeners during startup cleanup', async () => {
  expect(mapIncomingAuthUrl('https://example.test/auth/callback')).toBeNull();
  expect(mapIncomingAuthUrl('sysfit://wrong/auth/callback')).toBeNull();
  expect(mapIncomingAuthUrl('sysfit://auth/settings')).toBeNull();
  expect(mapIncomingAuthUrl('sysfit://auth/reset-password?code=r')).toBe('/auth/reset-password?code=r');
  const navigate = vi.fn(), remove = vi.fn();
  const event = {url:native+'callback?code=g'};
  bridge.launch.mockResolvedValue(event);
  bridge.listen.mockResolvedValue({remove});
  const dispose = initAuthDeepLinks(navigate);
  bridge.listen.mock.calls[0][1](event);
  await Promise.resolve();
  expect(navigate).toHaveBeenCalledExactlyOnceWith('/auth/callback?code=g');
  dispose();
  const close = initAuthDeepLinks(navigate);
  close();
  await Promise.resolve();
  expect(remove).toHaveBeenCalledTimes(2);
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('reports sending restrictions and rate limits without claiming delivery', async () => {
  failure = {code:'email_address_not_authorized',msg:'address not authorized'};
  await expect(auth.resendVerificationEmail(address)).rejects.toThrow(/cannot send/);
  failure = {code:'over_email_send_rate_limit',msg:'rate limit'};
  await expect(auth.resendVerificationEmail(address)).rejects.toThrow(/sending limit/);
  expect((await getSupabaseBrowserClient().auth.getSession()).data.session).toBeNull();
});
