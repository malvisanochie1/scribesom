import { create } from 'zustand';
import { accounts } from '@/config/accounts';
import { reportError } from '@/lib/diagnostics';
import { secureValues } from '../settings/secure-values';
import { AuthError, refreshSession, sessionSchema, verifyCode, type Session } from './auth-client';

const SESSION_NAME = 'scribesom.session';
const REFRESH_MARGIN_SECONDS = 120;

interface AuthState {
  isLoaded: boolean;
  session: Session | null;
  load(): Promise<void>;
  signIn(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

export const useAuth = create<AuthState>()((set, get) => {
  const keep = async (session: Session) => {
    await secureValues.set(SESSION_NAME, JSON.stringify(session));
    set({ session });
  };

  return {
    isLoaded: !accounts.isEnabled,
    session: null,

    async load() {
      if (!accounts.isEnabled) return;
      try {
        const saved = await secureValues.get(SESSION_NAME);
        if (saved) {
          const session = sessionSchema.parse(JSON.parse(saved));
          set({ session });
          if (session.expires_at - Date.now() / 1000 < REFRESH_MARGIN_SECONDS) {
            await keep(await refreshSession(session));
          }
        }
      } catch (error) {
        reportError('restore session', error);
        // Without internet the person stays signed in, so a recording can always start.
        const isTemporary =
          error instanceof AuthError && ['offline', 'server', 'too-many'].includes(error.problem);
        if (!isTemporary) await get().signOut();
      } finally {
        set({ isLoaded: true });
      }
    },

    async signIn(email, code) {
      await keep(await verifyCode(email, code));
    },

    async signOut() {
      await secureValues.remove(SESSION_NAME).catch((error) => reportError('sign out', error));
      set({ session: null });
    },
  };
});

export function needsSignIn({ isLoaded, session }: AuthState): boolean {
  return accounts.isEnabled && isLoaded && !session;
}
