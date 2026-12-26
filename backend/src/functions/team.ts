import { z } from 'zod';
import { reply, replyToPreflight } from '../lib/http';
import { createSupabase, readSecretKey, type Supabase } from '../lib/supabase';
import { createTeamService, TeamError } from '../team/team-service';

const MAX_REQUEST_CHARACTERS = 2000;

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const role = z.enum(['admin', 'member']);
const requestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('owner'), email, ownerCode: z.string().trim().max(200) }),
  z.strictObject({
    action: z.literal('add'),
    email,
    name: z.string().trim().max(120),
    role,
  }),
  z.strictObject({ action: z.literal('code'), userId: z.uuid() }),
  z.strictObject({ action: z.literal('role'), userId: z.uuid(), role }),
  z.strictObject({ action: z.literal('remove'), userId: z.uuid() }),
]);

const url = Deno.env.get('SUPABASE_URL') ?? '';
const supabase: Supabase = createSupabase(url, readSecretKey(Deno.env.get));
const team = createTeamService(supabase, url, Deno.env.get('OWNER_CODE') ?? '');

async function handle(request: Request): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_REQUEST_CHARACTERS) return reply({ error: 'too_large' }, 413);
  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(JSON.parse(text));
  } catch {
    return reply({ error: 'invalid_request' }, 400);
  }

  if (body.action === 'owner') {
    return reply(await team.openAsOwner(body.email, body.ownerCode));
  }

  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
  if (!token) return reply({ error: 'not_allowed' }, 401);
  switch (body.action) {
    case 'add':
      return reply(await team.add(token, body));
    case 'code':
      return reply(await team.createCode(token, body.userId));
    case 'role':
      await team.changeRole(token, body.userId, body.role);
      return reply({ ok: true });
    case 'remove':
      await team.remove(token, body.userId);
      return reply({ ok: true });
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return replyToPreflight();
  if (request.method !== 'POST') return reply({ error: 'not_found' }, 404);
  try {
    return await handle(request);
  } catch (error) {
    if (error instanceof TeamError) return reply({ error: error.problem }, error.status);
    await supabase
      .call('/rest/v1/problems', {
        method: 'POST',
        body: { place: 'team', detail: String(error).slice(0, 2000) },
      })
      .catch(() => {});
    return reply({ error: 'server' }, 500);
  }
});
