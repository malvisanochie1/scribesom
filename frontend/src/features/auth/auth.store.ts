import { create } from 'zustand';
import { reportError } from '@/lib/diagnostics';
import { RequestError } from '@/lib/request';
import { secureValues } from '@/lib/secure-values';
import {
  closeSession,
  openSession,
  refreshSession,
  sessionSchema,
  type Session,
} from './auth-client';

const SESSION_NAME = 'scribesom.session';
const REFRESH_MARGIN_SECONDS = 120;
/** Service keys that earlier versions kept on the phone; the server holds them now. */
const OLD_KEY_NAMES = ['scribesom.groq', 'scribesom.gemini'];

interface AuthState {
  isLoaded: boolean;
  session: Session | null;
  load(): Promise<void>;
  signIn(email: string, code: string): Promise<void>;
  /** Forgets the session on this phone. Use `signOut` from the team feature to leave tidily. */
  forget(): Promise<void>;
}

let refreshing: Promise<Session> | null = null;

export const useAuth = create<AuthState>()((set) => ({
  isLoaded: false,
  session: null,

  async load() {
    try {
      const saved = await secureValues.get(SESSION_NAME);
      if (saved) set({ session: sessionSchema.parse(JSON.parse(saved)) });
    } catch (error) {
      reportError('restore session', error);
    } finally {
      set({ isLoaded: true });
    }
    await Promise.all(OLD_KEY_NAMES.map((name) => secureValues.remove(name))).catch(() => {});
  },

  async signIn(email, code) {
    await keepSession(await openSession(email, code));
  },

  async forget() {
    const { session } = useAuth.getState();
    if (session) await closeSession(session).catch(() => {});
    await secureValues.remove(SESSION_NAME).catch((error) => reportError('sign out', error));
    set({ session: null });
  },
}));

async function keepSession(session: Session): Promise<Session> {
  await secureValues.set(SESSION_NAME, JSON.stringify(session));
  useAuth.setState({ session });
  return session;
}

/**
 * Gives a valid access token, renewing it when needed. Without internet the
 * person stays signed in, so a recording can always start.
 */
export async function getAccessToken(): Promise<string> {
  const { session } = useAuth.getState();
  if (!session) throw new RequestError('refused', 401, 'signed_out', 'Nobody is signed in');
  if (session.expires_at - Date.now() / 1000 > REFRESH_MARGIN_SECONDS) return session.access_token;

  refreshing ??= refreshSession(session)
    .then(keepSession)
    .finally(() => (refreshing = null));
  try {
    return (await refreshing).access_token;
  } catch (error) {
    // The server no longer knows this session: it was closed, or the member was removed.
    if (error instanceof RequestError && [400, 401, 403].includes(error.status)) {
      reportError('renew session', error);
      await secureValues.remove(SESSION_NAME).catch(() => {});
      useAuth.setState({ session: null });
    }
    throw error;
  }
}
