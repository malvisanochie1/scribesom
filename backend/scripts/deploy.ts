import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { bundle } from './bundle';
import { openProject, requireEnv, type Project } from './management-api';

const CODE_LIFETIME_SECONDS = 24 * 60 * 60;

const EMAIL = `<h2>Your Scribesom code</h2>
<p>Enter this code in the app to sign in:</p>
<p style="font-size:28px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
<p>It works once, for 24 hours. If you did not ask for it, ignore this email.</p>`;

async function applyMigrations(project: Project): Promise<void> {
  const applied = new Set(
    z
      .array(z.object({ name: z.string().nullish() }))
      .parse(await project.request('/database/migrations'))
      .map(({ name }) => name),
  );
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.sql$/, '');
    if (applied.has(name)) continue;
    await project.request('/database/migrations', {
      method: 'POST',
      body: { name, query: readFileSync(new URL(file, folder), 'utf8') },
    });
    console.info(`Applied ${name}`);
  }
}

/** Gives the database and the note writer a fresh shared secret on every deployment. */
async function shareSecrets(project: Project): Promise<void> {
  const secret = randomBytes(32).toString('hex');
  await project.request('/secrets', {
    method: 'POST',
    body: [
      { name: 'NOTE_WRITER_SECRET', value: secret },
      { name: 'GROQ_API_KEY', value: requireEnv('GROQ_API_KEY') },
      { name: 'GEMINI_API_KEY', value: requireEnv('GEMINI_API_KEY') },
    ],
  });
  const values = {
    worker_secret: secret,
    note_writer_url: `${project.url}/functions/v1/note-writer`,
  };
  for (const [name, value] of Object.entries(values)) {
    await project.query(`
      do $$ begin
        if exists (select 1 from vault.secrets where name = '${name}') then
          perform vault.update_secret((select id from vault.secrets where name = '${name}'), '${value}');
        else
          perform vault.create_secret('${value}', '${name}');
        end if;
      end $$`);
  }
}

async function configureSignIn(project: Project): Promise<void> {
  await project.request('/config/auth', {
    method: 'PATCH',
    body: {
      disable_signup: true,
      external_anonymous_users_enabled: false,
      mailer_otp_exp: CODE_LIFETIME_SECONDS,
      mailer_otp_length: 8,
      refresh_token_rotation_enabled: true,
    },
  });
  try {
    await project.request('/config/auth', {
      method: 'PATCH',
      body: {
        mailer_subjects_magic_link: 'Your Scribesom code',
        mailer_templates_magic_link_content: EMAIL,
      },
    });
  } catch (error) {
    console.info(`::warning::The sign-in email could not be changed: ${String(error)}`);
  }
}

async function showPublicKey(project: Project): Promise<void> {
  const keys = z
    .array(
      z.object({ name: z.string(), type: z.string().nullish(), api_key: z.string().nullish() }),
    )
    .parse(await project.request('/api-keys'));
  const key =
    keys.find(({ type }) => type === 'publishable') ?? keys.find(({ name }) => name === 'anon');
  console.info(`Public key: ${key?.api_key ?? 'none'}`);
}

const project = openProject(requireEnv('SUPABASE_PROJECT'), requireEnv('SUPABASE_ACCESS_TOKEN'));
await applyMigrations(project);
await configureSignIn(project);
for (const name of ['team', 'note-writer']) {
  await project.deployFunction(name, await bundle(`src/functions/${name}.ts`));
  console.info(`Deployed ${name}`);
}
await shareSecrets(project);
await showPublicKey(project);
