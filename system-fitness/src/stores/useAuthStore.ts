import { create } from 'zustand';
import type { UserProfile } from '../domain/types';

interface AuthState {
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  isReady: boolean;
  setUser: (user: UserProfile) => void;
  clearUser: () => void;
  syncUser: (user: UserProfile | null) => void;
  setReady: (ready: boolean) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  currentUser: null,
  isAuthenticated: false,
  isReady: false,
  setUser: (user) => set({ currentUser: user, isAuthenticated: true }),
  clearUser: () => set({ currentUser: null, isAuthenticated: false }),
  syncUser: (user) => set({ currentUser: user, isAuthenticated: Boolean(user) }),
  setReady: (ready) => set({ isReady: ready }),
}));
