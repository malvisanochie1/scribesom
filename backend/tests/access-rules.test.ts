import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const migration = (name: string) =>
  readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8').replace(
    /^create extension.*$/gm,
    '',
  );

/** The parts of the hosted platform that the migrations rely on. */
const PLATFORM = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage; create schema net; create schema cron; create schema vault;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.user', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create table net._http_response (id bigint, status_code int, content text, timed_out boolean, error_msg text);
  create table net.calls (url text);
  create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $$ insert into net.calls values (url); select count(*) from net.calls $$;
  create view vault.decrypted_secrets as select 'note_writer_url' as name, 'https://writer' as decrypted_secret;
  create table cron.job_run_details (end_time timestamptz);
  create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
`;

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const MEMBER = '00000000-0000-0000-0000-00000000000b';
const OTHER = '00000000-0000-0000-0000-00000000000c';
const STRANGER = '00000000-0000-0000-0000-00000000000d';
const TEACHING = 'teaching-1798200000000-abc123';
const CLIPS = JSON.stringify([{ name: 'clip-000.m4a' }]);
const NOTE = JSON.stringify({ title: 'Love' });

let database: PGlite;

async function as<T extends object>(user: string | null, sql: string, role = 'authenticated') {
  return database.transaction(async (transaction) => {
    await transaction.exec(
      `select set_config('request.user', '${user ?? ''}', true); set local role ${role};`,
    );
    return (await transaction.query<T>(sql)).rows;
  });
}

beforeAll(async () => {
  database = new PGlite();
  await database.exec(PLATFORM);
  await database.exec(migration('0001_team_and_teachings.sql'));
  await database.exec(migration('0002_note_writer.sql'));
  await database.exec(migration('0003_shorter_waits.sql'));
  await database.exec(migration('0004_tidy_recordings.sql'));
  await database.exec(`
    insert into auth.users values
      ('${ADMIN}', 'admin@church.org'), ('${MEMBER}', 'member@church.org'),
      ('${OTHER}', 'other@church.org'), ('${STRANGER}', 'stranger@web.com');
    select public.claim_ownership('${ADMIN}', 'Admin@church.org');
    insert into public.members (user_id, email) values
      ('${MEMBER}', 'member@church.org'), ('${OTHER}', 'other@church.org');
  `);
  await as(
    MEMBER,
    `insert into public.teachings (id, recorded_at, source, clips) values ('${TEACHING}', now(), 'microphone', '${CLIPS}')`,
  );
});

describe('people outside the team', () => {
  it.each([
    ['a signed-in stranger', STRANGER, 'authenticated'],
    ['a visitor', null, 'anon'],
  ])('%s sees and changes nothing', async (_label, user, role) => {
    for (const table of [
      'members',
      'church',
      'teachings',
      'problems',
      'jobs',
      'sign_in_attempts',
    ]) {
      const rows = await as(user, `select * from public.${table}`, role).catch(() => []);
      expect(rows, table).toEqual([]);
    }
    await expect(
      as(
        user,
        `insert into public.members (user_id, email, role) values ('${STRANGER}', 's@w.com', 'admin')`,
        role,
      ),
    ).rejects.toThrow();
    await expect(
      as(
        user,
        `insert into public.teachings (id, recorded_at, source) values ('teaching-1798200000001', now(), 'upload')`,
        role,
      ),
    ).rejects.toThrow();
    await expect(
      as(
        user,
        `insert into storage.objects values ('recordings', '${TEACHING}/clip-000.m4a')`,
        role,
      ),
    ).rejects.toThrow();
    for (const call of [
      `submit_teaching('${TEACHING}')`,
      `retry_teaching('${TEACHING}')`,
      `save_note('${TEACHING}', 1, 'x', 'x', '${NOTE}', 'approved')`,
    ]) {
      await expect(as(user, `select public.${call}`, role), call).rejects.toThrow();
    }
  });

  it('cannot take over a team that already has an admin', async () => {
    const rows = await as<{ claimed: boolean }>(
      null,
      `select public.claim_ownership('${STRANGER}', 's@w.com') as claimed`,
      'service_role',
    );
    expect(rows[0].claimed).toBe(false);
  });
});

describe('members', () => {
  it('cannot reach the server’s own tools', async () => {
    for (const call of [
      'claim_job()',
      `start_request('https://x', '{}', '{}')`,
      'read_request(1)',
      `claim_ownership('${MEMBER}', 'm@c.org')`,
      `change_member('${MEMBER}', 'admin')`,
      `allow_attempt('x', 1)`,
      'wake_note_writer()',
      'tidy_recordings()',
    ]) {
      await expect(as(MEMBER, `select * from public.${call}`), call).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it('cannot promote themselves, change the church or skip the review', async () => {
    await expect(
      as(MEMBER, `update public.members set role = 'admin' where user_id = '${MEMBER}'`),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(MEMBER, `update public.teachings set status = 'approved' where id = '${TEACHING}'`),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(
        MEMBER,
        `insert into public.teachings (id, recorded_at, source, status) values ('teaching-1798200000002', now(), 'upload', 'approved')`,
      ),
    ).rejects.toThrow(/permission denied/);
    await as(MEMBER, `update public.church set name = 'Hacked'`);
    const [church] = await as<{ name: string }>(MEMBER, 'select name from public.church');
    expect(church.name).toBe('');
    expect(await as(MEMBER, 'select * from public.problems')).toEqual([]);
  });

  it('can only upload to and delete their own teachings', async () => {
    await expect(
      as(OTHER, `insert into storage.objects values ('recordings', '${TEACHING}/clip-000.m4a')`),
    ).rejects.toThrow(/row-level security/);
    await expect(as(OTHER, `select public.submit_teaching('${TEACHING}')`)).rejects.toThrow(
      /not_found/,
    );
    await as(OTHER, `delete from public.teachings where id = '${TEACHING}'`);
    expect(await as(OTHER, `select id from public.teachings`)).toHaveLength(1);
    await as(
      MEMBER,
      `insert into storage.objects values ('recordings', '${TEACHING}/clip-000.m4a')`,
    );
    expect(await as(OTHER, 'select name from storage.objects')).toHaveLength(1);
  });

  it('send a teaching to the note writer once', async () => {
    await as(MEMBER, `select public.submit_teaching('${TEACHING}')`);
    await expect(as(MEMBER, `select public.submit_teaching('${TEACHING}')`)).rejects.toThrow();
    const claimed = await as(null, 'select * from public.claim_job()', 'service_role');
    expect(claimed).toHaveLength(1);
    expect(await as(null, 'select * from public.claim_job()', 'service_role')).toHaveLength(0);
    await expect(
      as(MEMBER, `insert into storage.objects values ('recordings', '${TEACHING}/clip-001.m4a')`),
    ).rejects.toThrow(/row-level security/);
  });

  it('cannot overwrite a colleague’s newer edit', async () => {
    await database.exec(
      `update public.teachings set status = 'ready', note = '${NOTE}', version = 2 where id = '${TEACHING}'`,
    );
    const save = (version: number, status = 'ready') =>
      `select public.save_note('${TEACHING}', ${version}, 'Love', 'Ada', '${NOTE}', '${status}') as version`;
    await expect(as(OTHER, save(1))).rejects.toThrow(/changed_elsewhere/);
    expect(await as(OTHER, save(2, 'approved'))).toEqual([{ version: 3 }]);
    await expect(as(MEMBER, save(2))).rejects.toThrow(/changed_elsewhere/);
    await expect(as(MEMBER, save(3, 'failed'))).rejects.toThrow(/invalid_note/);
  });

  it('are held to a sensible number of teachings and reports a day', async () => {
    await expect(
      as(
        OTHER,
        `insert into public.teachings (id, recorded_at, source)
         select 'teaching-' || (1798300000000 + n), now(), 'upload' from generate_series(1, 41) n`,
      ),
    ).rejects.toThrow(/daily_limit/);
    await as(OTHER, `select public.report_problem('app', 'x') from generate_series(1, 100)`);
    expect(await as(ADMIN, 'select id from public.problems')).toHaveLength(60);
  });

  it('refuse oversized or badly named teachings', async () => {
    for (const id of ['../../etc', 'teaching-1', `teaching-1798200000009-${'a'.repeat(40)}`]) {
      await expect(
        as(
          MEMBER,
          `insert into public.teachings (id, recorded_at, source) values ('${id}', now(), 'upload')`,
        ),
      ).rejects.toThrow();
    }
  });
});

describe('admins', () => {
  it('change the church details and delete any teaching', async () => {
    await as(ADMIN, `update public.church set name = 'Grace Chapel'`);
    const [church] = await as<{ name: string }>(MEMBER, 'select name from public.church');
    expect(church.name).toBe('Grace Chapel');
    await as(ADMIN, `delete from public.teachings where id = '${TEACHING}'`);
    expect(await as(MEMBER, 'select id from public.teachings')).toHaveLength(0);
  });

  it('always leave one admin, and a removed member loses access at once', async () => {
    const change = async (user: string, role: string | null) =>
      (
        await as<{ ok: boolean }>(
          null,
          `select public.change_member('${user}', ${role ? `'${role}'` : 'null'}) as ok`,
          'service_role',
        )
      )[0].ok;
    expect(await change(ADMIN, 'member')).toBe(false);
    expect(await change(ADMIN, null)).toBe(false);
    expect(await change(MEMBER, 'admin')).toBe(true);
    expect(await change(ADMIN, null)).toBe(true);
    expect(await as(ADMIN, 'select * from public.church')).toEqual([]);
  });

  it('are protected by a limit on sign-in codes', async () => {
    const rows = await as<{ ok: boolean }>(
      null,
      `select public.allow_attempt('email:a', 3) as ok from generate_series(1, 5)`,
      'service_role',
    );
    expect(rows.filter(({ ok }) => ok)).toHaveLength(3);
  });
});
