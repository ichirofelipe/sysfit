import { STARTER_RATING } from '../../lib/starterStats';
import { useAuthStore } from '../../stores/useAuthStore';

const standard = {rank:'E',rating:STARTER_RATING,gold:0} as const;

export function useHunterStart() {
  return useAuthStore(state=>state.currentUser?.starter) ?? standard;
}
