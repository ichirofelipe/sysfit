import type { AuthGateway } from '../domain/contracts';
import type { UserProfile } from '../domain/types';

const MOCK_DELAY = 300;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let storedUser: UserProfile | null = null;
const listeners = new Set<(user: UserProfile | null) => void>();

function notify() {
  listeners.forEach((listener) => listener(storedUser));
}

export const mockAuthGateway: AuthGateway = {
  async signUp(email: string, _password: string, name: string): Promise<void> {
    await delay(MOCK_DELAY);
    void email;
    void name;
  },

  async resendVerificationEmail(email: string): Promise<void> {
    await delay(MOCK_DELAY);
    void email;
  },

  async verifyEmailCode() {
    throw new Error('Email verification requires the hosted sign-in service.');
  },

  async logIn(): Promise<UserProfile> {
    await delay(MOCK_DELAY);

    if (!storedUser) {
      storedUser = {
        id: crypto.randomUUID(),
        name: 'Hunter',
        age: 25,
        sex: 'male',
        heightCm: 175,
        weightKg: 72,
        fitnessGoal: 'general',
        bodyProfile: 'balanced',
        createdAt: new Date().toISOString(),
        onboardingComplete: false,
      };
    }

    notify();
    return storedUser;
  },

  async signInWithGoogle(): Promise<void> {
    await delay(MOCK_DELAY);

    if (!storedUser) {
      storedUser = {
        id: crypto.randomUUID(),
        name: 'Hunter',
        age: 25,
        sex: 'other',
        heightCm: 175,
        weightKg: 72,
        fitnessGoal: 'general',
        bodyProfile: 'balanced',
        createdAt: new Date().toISOString(),
        onboardingComplete: false,
      };
    }

    notify();
  },

  async logOut(): Promise<void> {
    await delay(MOCK_DELAY);
    storedUser = null;
    notify();
  },

  async getCurrentUser(): Promise<UserProfile | null> {
    await delay(MOCK_DELAY);
    return storedUser;
  },

  onAuthStateChange(callback: (user: UserProfile | null) => void): () => void {
    listeners.add(callback);
    return () => listeners.delete(callback);
  },

  async requestPasswordReset(email: string): Promise<void> {
    await delay(MOCK_DELAY);
    void email;
  },

  async updatePassword(password: string): Promise<void> {
    await delay(MOCK_DELAY);
    void password;
  },

  async markOnboardingComplete(): Promise<UserProfile> {
    await delay(MOCK_DELAY);

    if (!storedUser) {
      throw new Error('No authenticated user found.');
    }

    storedUser = {
      ...storedUser,
      onboardingComplete: true,
    };

    notify();
    return storedUser;
  },
};
