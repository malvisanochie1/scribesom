import { z } from 'zod';
import { isSameSecret, reply } from '../src/lib/http';
import { createSupabase, readSecretKey } from '../src/lib/supabase';

/**
 * Exists only while the live check runs. It makes the pretend people the check
 * needs, and answers only to a secret that is made up for that one run.
 */
const supabase = createSupabase(Deno.env.get('SUPABASE_URL') ?? '', readSecretKey(Deno.env.get));

const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), email: z.email(), role: z.enum(['admin', 'member']) }),
  z.object({ action: z.literal('code'), email: z.email() }),
  z.object({ action: z.literal('delete'), userId: z.uuid() }),
]);

async function makeCode(email: string) {
  return z.object({ id: z.string(), email_otp: z.string() }).parse(
    await supabase.call('/auth/v1/admin/generate_link', {
      method: 'POST',
      body: { type: 'magiclink', email },
    }),
  );
}

Deno.serve(async (request) => {
  const secret = request.headers.get('x-check-secret') ?? '';
  if (!isSameSecret(secret, Deno.env.get('LIVE_CHECK_SECRET') ?? '')) {
    return reply({ error: 'not_allowed' }, 401);
  }
  try {
    const body = requestSchema.parse(await request.json());
    if (body.action === 'delete') {
      const teachings = z
        .array(z.object({ id: z.string(), clips: z.array(z.object({ name: z.string() })) }))
        .parse(
          await supabase.call(`/rest/v1/teachings?select=id,clips&created_by=eq.${body.userId}`),
        );
      for (const { id, clips } of teachings) {
        await supabase.call('/storage/v1/object/recordings', {
          method: 'DELETE',
          body: { prefixes: clips.map(({ name }) => `${id}/${name}`) },
        });
        await supabase.call(`/rest/v1/teachings?id=eq.${id}`, { method: 'DELETE' });
      }
      await supabase.call(`/auth/v1/admin/users/${body.userId}`, { method: 'DELETE' });
      return reply({ ok: true });
    }
    if (body.action === 'create') {
      await supabase.call('/auth/v1/admin/users', {
        method: 'POST',
        body: { email: body.email, email_confirm: true },
      });
    }
    const { id, email_otp: code } = await makeCode(body.email);
    if (body.action === 'create') {
      await supabase.call('/rest/v1/members', {
        method: 'POST',
        body: { user_id: id, email: body.email, role: body.role },
        prefer: 'return=minimal',
      });
    }
    return reply({ userId: id, code });
  } catch (error) {
    return reply({ error: String(error) }, 500);
  }
});
