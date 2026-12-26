import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { noteSchema } from '@shared/notes/note.types';
import { z } from 'zod';
import { describeNote } from '../src/notes/check-recording';
import { bundle } from './bundle';
import { openProject, requireEnv } from './management-api';

/** Uses the deployed server the way a church team would, then removes every trace. */
const HELPER = 'live-check';
const LONGEST_WAIT_MS = 25 * 60_000;
const CLIP_SECONDS = 600;

const project = openProject(requireEnv('SUPABASE_PROJECT'), requireEnv('SUPABASE_ACCESS_TOKEN'));
const audioFolder = process.argv[2];
const secret = randomBytes(24).toString('hex');
const run = Date.now();
const startedAt = Date.now();
const log = (message: string) =>
  console.info(`${Math.round((Date.now() - startedAt) / 1000)}s ${message}`);

const keys = z
  .array(z.object({ name: z.string(), type: z.string().nullish(), api_key: z.string().nullish() }))
  .parse(await project.request('/api-keys'));
const publicKey =
  (keys.find(({ type }) => type === 'publishable') ?? keys.find(({ name }) => name === 'anon'))
    ?.api_key ?? '';

interface Reply {
  status: number;
  body: unknown;
}

async function call(
  path: string,
  init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<Reply> {
  const { method = 'POST', token, body, headers } = init;
  const response = await fetch(`${project.url}${path}`, {
    method,
    headers: {
      apikey: publicKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body instanceof Uint8Array ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  try {
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } catch {
    return { status: response.status, body: text };
  }
}

const personSchema = z.object({ userId: z.string(), code: z.string() });
const sessionSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  user: z.object({ id: z.string() }),
});
const people: string[] = [];

const help = async (body: object) => {
  const { status, body: answer } = await call(`/functions/v1/${HELPER}`, {
    body,
    headers: { 'x-check-secret': secret },
  });
  assert.equal(status, 200, JSON.stringify(answer));
  return answer;
};
const signIn = async (email: string, code: string) => {
  const { status, body } = await call('/auth/v1/verify', {
    body: { type: 'email', email, token: code },
  });
  assert.equal(status, 200, JSON.stringify(body));
  const session = sessionSchema.parse(body);
  people.push(session.user.id);
  return session.access_token;
};
const get = (path: string, token?: string) => call(path, { method: 'GET', token });

async function checkTeam(): Promise<string> {
  const adminEmail = `admin-${run}@example.com`;
  const admin = personSchema.parse(
    await help({ action: 'create', email: adminEmail, role: 'admin' }),
  );
  assert.match(admin.code, /^\d{8}$/);
  const adminToken = await signIn(adminEmail, admin.code);
  const reused = await call('/auth/v1/verify', {
    body: { type: 'email', email: adminEmail, token: admin.code },
  });
  assert.notEqual(reused.status, 200, 'a code worked twice');
  log('Admin signed in; the code cannot be used again');

  const email = `member-${run}@example.com`;
  const added = await call('/functions/v1/team', {
    token: adminToken,
    body: { action: 'add', email, name: 'Test Member', role: 'member' },
  });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  const { code } = z.object({ code: z.string() }).parse(added.body);
  const memberToken = await signIn(email, code);
  log('Admin added a member, who signed in with the code');

  for (const body of [
    { action: 'add', email: 'x@example.com', name: '', role: 'admin' },
    { action: 'remove', userId: people[0] },
    { action: 'role', userId: people[1], role: 'admin' },
  ]) {
    const refused = await call('/functions/v1/team', { token: memberToken, body });
    assert.equal(refused.status, 403, `a member could ${body.action}`);
  }
  assert.deepEqual(
    (await call('/functions/v1/team', { token: memberToken, body: { action: 'claim' } })).body,
    {
      isOwner: false,
    },
  );
  const guess = await call('/functions/v1/team', {
    body: { action: 'owner', email: adminEmail, ownerCode: 'not-the-owner-code' },
  });
  assert.equal(guess.status, 403, 'a wrong owner code was accepted');
  const junk = await call('/functions/v1/team', {
    body: { action: 'owner', email: 'x'.repeat(5000) },
  });
  assert.equal(junk.status, 413);
  assert.equal((await call('/functions/v1/team', { body: { action: 'drop' } })).status, 400);
  assert.equal((await call('/functions/v1/note-writer', { body: {} })).status, 401);
  const signUp = await call('/auth/v1/otp', {
    body: { email: `new-${run}@example.com`, create_user: true },
  });
  assert.notEqual(signUp.status, 200, 'a stranger could sign up');
  for (const table of ['members', 'teachings', 'church', 'problems', 'jobs']) {
    const { status, body } = await get(`/rest/v1/${table}?select=*`);
    assert.ok(status !== 200 || (Array.isArray(body) && body.length === 0), `${table} is open`);
  }
  log('Members cannot act as admins; strangers cannot sign up or read anything');
  return memberToken;
}

async function checkTeaching(token: string): Promise<void> {
  const id = `teaching-${run}-check`;
  const files = readdirSync(audioFolder).sort();
  const created = await call('/rest/v1/teachings', {
    token,
    body: {
      id,
      recorded_at: new Date(run).toISOString(),
      source: 'upload',
      duration_seconds: files.length * CLIP_SECONDS,
      clips: files.map((name, index) => ({
        name,
        mimeType: 'audio/mp4',
        startSeconds: index * CLIP_SECONDS,
        durationSeconds: CLIP_SECONDS,
      })),
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  try {
    for (const name of files) {
      const uploaded = await call(`/storage/v1/object/recordings/${id}/${name}`, {
        token,
        body: new Uint8Array(readFileSync(`${audioFolder}/${name}`)),
        headers: { 'Content-Type': 'audio/mp4', 'x-upsert': 'true' },
      });
      assert.equal(uploaded.status, 200, JSON.stringify(uploaded.body));
    }
    const submitted = await call('/rest/v1/rpc/submit_teaching', { token, body: { p_id: id } });
    assert.equal(submitted.status, 204, JSON.stringify(submitted.body));
    log(`Uploaded ${files.length} parts`);

    const rowSchema = z.array(
      z.object({
        status: z.string(),
        version: z.number(),
        progress: z.unknown(),
        wait_reason: z.string().nullable(),
        failure: z.string().nullable(),
        note: noteSchema.nullable(),
      }),
    );
    let last = '';
    for (;;) {
      assert.ok(Date.now() - run < LONGEST_WAIT_MS, 'the note took too long');
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const [row] = rowSchema.parse(
        (await get(`/rest/v1/teachings?id=eq.${id}&select=*`, token)).body,
      );
      const state = JSON.stringify([row.status, row.progress, row.wait_reason, row.failure]);
      if (state !== last) log(state);
      last = state;
      assert.notEqual(row.status, 'failed');
      if (row.status !== 'ready' || !row.note) continue;

      console.info(`\n${describeNote(row.note)}\n\n${row.note.flags.length} flags\n`);
      const save = (version: number) =>
        call('/rest/v1/rpc/save_note', {
          token,
          body: {
            p_id: id,
            p_version: version,
            p_title: 'Checked',
            p_teacher: 'Tester',
            p_note: row.note,
            p_status: 'approved',
          },
        });
      assert.equal((await save(row.version)).status, 200);
      assert.equal((await save(row.version)).status, 409, 'an old edit replaced a newer one');
      log('Note approved; an outdated edit was refused');
      return;
    }
  } finally {
    await call(`/storage/v1/object/recordings`, {
      method: 'DELETE',
      token,
      body: { prefixes: files.map((name) => `${id}/${name}`) },
    });
    const deleted = await call(`/rest/v1/teachings?id=eq.${id}`, { method: 'DELETE', token });
    log(`Test teaching removed (${deleted.status})`);
  }
}

await project.request('/secrets', {
  method: 'POST',
  body: [{ name: 'LIVE_CHECK_SECRET', value: secret }],
});
await project.deployFunction(HELPER, await bundle('scripts/live-check-helper.ts'));
await new Promise((resolve) => setTimeout(resolve, 8000));
try {
  const token = await checkTeam();
  if (audioFolder) await checkTeaching(token);
  console.info('ALL CHECKS PASSED');
} finally {
  for (const userId of people) await help({ action: 'delete', userId }).catch(console.info);
  await project.deleteFunction(HELPER);
  await project.request('/secrets', { method: 'DELETE', body: ['LIVE_CHECK_SECRET'] });
  const problems = await project.query(
    'select created_at, place, left(detail, 300) as detail from public.problems order by id desc limit 12',
  );
  console.info('Problems on record:', JSON.stringify(problems, null, 1));
}
