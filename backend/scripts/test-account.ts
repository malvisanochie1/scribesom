import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { bundle } from './bundle';
import { openProject, requireEnv } from './management-api';

/**
 * Lends the Android check an admin account and takes it back afterwards, together
 * with everything that account made: `test-account create` and `test-account delete`.
 */
const HELPER = 'live-check';
const STATE = 'test-account.json';
const stateSchema = z.object({ secret: z.string(), userId: z.string(), startedAt: z.number() });
const accountSchema = z.object({ userId: z.string(), code: z.string() });

const project = openProject(requireEnv('SUPABASE_PROJECT'), requireEnv('SUPABASE_ACCESS_TOKEN'));

async function askHelper(secret: string, body: object): Promise<unknown> {
  const response = await fetch(`${project.url}/functions/v1/${HELPER}`, {
    method: 'POST',
    headers: { 'x-check-secret': secret, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Helper: ${response.status} ${await response.text()}`);
  return response.json();
}

async function create(): Promise<void> {
  const secret = randomBytes(24).toString('hex');
  await project.request('/secrets', {
    method: 'POST',
    body: [{ name: 'LIVE_CHECK_SECRET', value: secret }],
  });
  await project.deployFunction(HELPER, await bundle('scripts/live-check-helper.ts'));
  await new Promise((resolve) => setTimeout(resolve, 8000));
  const email = `android-${Date.now()}@example.com`;
  const { userId, code } = accountSchema.parse(
    await askHelper(secret, { action: 'create', email, role: 'admin' }),
  );
  console.info(`::add-mask::${code}`);
  writeFileSync(STATE, JSON.stringify({ secret, userId, startedAt: Date.now() }));
  writeFileSync(requireEnv('GITHUB_ENV'), `SIGN_IN_EMAIL=${email}\nSIGN_IN_CODE=${code}\n`, {
    flag: 'a',
  });
}

async function remove(): Promise<void> {
  const { secret, userId, startedAt } = stateSchema.parse(JSON.parse(readFileSync(STATE, 'utf8')));
  const problems = await project.query(
    `select place, left(detail, 300) as detail from public.problems
     where created_at >= to_timestamp(${startedAt / 1000}) order by id`,
  );
  console.info('Problems reported:', JSON.stringify(problems, null, 1));
  await askHelper(secret, { action: 'delete', userId });
  await project.query(
    `delete from public.problems where created_at >= to_timestamp(${startedAt / 1000})`,
  );
  await project.deleteFunction(HELPER);
  await project.request('/secrets', { method: 'DELETE', body: ['LIVE_CHECK_SECRET'] });
}

await (process.argv[2] === 'create' ? create() : remove());
