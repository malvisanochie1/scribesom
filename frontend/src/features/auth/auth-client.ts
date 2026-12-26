import { z } from 'zod';
import { server } from '@/config/server';
import { requestJson } from '@/lib/request';

export const sessionSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_at: z.number(),
  user: z.object({ id: z.string(), email: z.string() }),
});

export type Session = z.infer<typeof sessionSchema>;

const MEMBER_CODE = /^\d{8}$/;

const post = (path: string, body: object) =>
  requestJson(`${server.url}${path}`, {
    method: 'POST',
    headers: { apikey: server.publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const verify = async (email: string, token: string) =>
  sessionSchema.parse(await post('/auth/v1/verify', { type: 'email', email, token }));

/**
 * Members type the one-time code their admin sent them. The owner types the
 * owner code instead, which the server exchanges for a one-time code.
 */
export async function openSession(email: string, code: string): Promise<Session> {
  if (MEMBER_CODE.test(code)) return verify(email, code);
  const reply = await post('/functions/v1/team', { action: 'owner', email, ownerCode: code });
  return verify(email, z.object({ code: z.string() }).parse(reply).code);
}

export async function refreshSession({ refresh_token }: Session): Promise<Session> {
  return sessionSchema.parse(
    await post('/auth/v1/token?grant_type=refresh_token', { refresh_token }),
  );
}

export async function closeSession({ access_token }: Session): Promise<void> {
  await requestJson(`${server.url}/auth/v1/logout?scope=local`, {
    method: 'POST',
    headers: { apikey: server.publicKey, Authorization: `Bearer ${access_token}` },
  });
}
