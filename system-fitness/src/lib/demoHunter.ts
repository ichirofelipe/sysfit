import { useAuthStore } from '../stores/useAuthStore';
import { localDemo } from './supabase';

export const demoHunterEmail = 'demo@example.test';

// The demo server reserves this login. A callsign or a beta rank can be shared.
export function useDemoSkills() {
  const email = useAuthStore(state => state.currentUser?.email);
  return email === demoHunterEmail && localDemo;
}
