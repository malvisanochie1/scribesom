import { z } from 'zod';
import { accounts } from '@/config/accounts';

const REQUEST_TIMEOUT_MS = 20000;

export type AuthProblem = 'offline' | 'not-a-member' | 'wrong-code' | 'too-many' | 'server';

export class AuthError extends Error {
  constructor(
    readonly problem: AuthProblem,
    detail: string,
  ) {
    super(`${problem}: ${detail}`);
    this.name = 'AuthError';
  }
}

export const sessionSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_at: z.number(),
  user: z.object({ id: z.string(), email: z.string() }),
});

export type Session = z.infer<typeof sessionSchema>;

const errorSchema = z.object({ error_code: z.string().optional() });

function classify(status: number, code: string | undefined): AuthProblem {
  if (status === 429) return 'too-many';
  if (status >= 500) return 'server';
  if (code === 'otp_disabled' || code === 'signup_disabled' || code === 'user_not_found') {
    return 'not-a-member';
  }
  return code === 'user_banned' ? 'not-a-member' : 'wrong-code';
}

async function post(path: string, body: object): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${accounts.url}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: accounts.publicKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const reply: unknown = await response.json().catch(() => ({}));
    if (response.ok) return reply;
    const code = errorSchema.safeParse(reply).data?.error_code;
    throw new AuthError(classify(response.status, code), `${response.status} ${code ?? ''}`);
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError('offline', String(error));
  } finally {
    clearTimeout(timer);
  }
}

/** Emails a sign-in code. Only people the admin has added receive one. */
export async function requestCode(email: string): Promise<void> {
  await post('otp', { email, create_user: false });
}

export async function verifyCode(email: string, token: string): Promise<Session> {
  return sessionSchema.parse(await post('verify', { type: 'email', email, token }));
}

export async function refreshSession({ refresh_token }: Session): Promise<Session> {
  return sessionSchema.parse(await post('token?grant_type=refresh_token', { refresh_token }));
}
