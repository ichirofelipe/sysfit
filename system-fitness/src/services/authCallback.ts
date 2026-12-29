import { callbackProblem } from '../lib/authRedirects';
import { getSupabaseBrowserClient } from '../lib/supabase';

type Result = { id: string; recovery: boolean };
const pending = new Map<string, Promise<Result>>();

async function exchange(code: string): Promise<Result> {
  const { data, error } = await getSupabaseBrowserClient().auth.exchangeCodeForSession(code);
  if (error || !data.session?.user) {
    throw new Error('This link could not be used. Open the latest link on the device and in the app or browser where you started, or try signing in with your password.');
  }
  // The SDK stores this marker with the verifier when resetPasswordForEmail starts.
  return { id: data.session.user.id, recovery: 'redirectType' in data && data.redirectType === 'recovery' };
}

// Strict Mode and Android launch events can deliver one callback more than once.
export async function completeCallback(search: string, hash: string) {
  const problem = callbackProblem(search, hash);
  if (problem) throw new Error(problem);
  const code = new URLSearchParams(search).get('code')?.trim();
  if (!code) throw new Error('This link has no sign-in code. Request another email or log in with your password.');
  let result = pending.get(code);
  if (!result) {
    result = exchange(code).finally(() => pending.delete(code));
    pending.set(code, result);
  }
  return result;
}
