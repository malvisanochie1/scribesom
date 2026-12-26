-- The queue that turns uploaded recordings into notes, one small step at a time.

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table public.jobs (
  teaching_id text primary key references public.teachings (id) on delete cascade,
  stage text not null default 'listening' check (stage in ('listening', 'writing', 'comparing')),
  transcript jsonb,
  draft jsonb,
  condensed jsonb,
  -- Which writer is having its turn, and how the earlier ones failed this round.
  option integer not null default 0,
  failures jsonb not null default '[]',
  rounds integer not null default 0,
  request_id bigint,
  request_started_at timestamptz,
  next_run_at timestamptz not null default now(),
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.jobs enable row level security;
revoke all on public.jobs from public, anon, authenticated;
grant all on public.jobs to service_role;

create table public.sign_in_attempts (
  source text not null,
  created_at timestamptz not null default now()
);
create index sign_in_attempts_source on public.sign_in_attempts (source, created_at);
alter table public.sign_in_attempts enable row level security;
revoke all on public.sign_in_attempts from public, anon, authenticated;
grant all on public.sign_in_attempts to service_role;

/* Calls the note writer when a job is due or its answer has arrived. */
create function public.wake_note_writer() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  is_due boolean;
begin
  select exists (
    select 1 from public.jobs
    where next_run_at <= now()
      and (locked_until is null or locked_until < now())
      and (
        request_id is null
        or request_started_at < now() - interval '300 seconds'
        or exists (select 1 from net._http_response where id = request_id)
      )
  ) into is_due;
  if not is_due then
    return;
  end if;
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'note_writer_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'worker_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  );
end
$$;

/* Hands one due job to a worker and keeps others away while it works. */
create function public.claim_job() returns setof public.jobs
language sql security definer set search_path = ''
as $$
  update public.jobs set locked_until = now() + interval '170 seconds'
  where teaching_id = (
    select teaching_id from public.jobs
    where next_run_at <= now()
      and (locked_until is null or locked_until < now())
      and (
        request_id is null
        or request_started_at < now() - interval '300 seconds'
        or exists (select 1 from net._http_response where id = request_id)
      )
    order by created_at
    limit 1
    for update skip locked
  )
  returning *
$$;

/*
 * Long answers outlast a server function, so the database itself waits for them:
 * the request goes out here and its answer is read when it has arrived.
 */
create function public.start_request(p_url text, p_headers jsonb, p_body jsonb) returns bigint
language sql security definer set search_path = ''
as $$
  select net.http_post(
    url := p_url, headers := p_headers, body := p_body, timeout_milliseconds := 280000
  )
$$;

create function public.read_request(p_id bigint)
returns table (status_code integer, content text, timed_out boolean, error_message text)
language sql security definer set search_path = ''
as $$
  select status_code, content, timed_out, error_msg from net._http_response where id = p_id
$$;

create function public.submit_teaching(p_id text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_member() or not public.owns_teaching(p_id, 'uploading') then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  if (select jsonb_array_length(clips) from public.teachings where id = p_id) = 0 then
    raise exception 'no_recording' using errcode = 'PT400';
  end if;
  update public.teachings
  set status = 'preparing', has_audio = true, progress = null, updated_at = now()
  where id = p_id;
  insert into public.jobs (teaching_id) values (p_id) on conflict do nothing;
  perform public.wake_note_writer();
end
$$;

/* Starts a failed or waiting teaching again, keeping the parts already listened to. */
create function public.retry_teaching(p_id text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_member() then
    raise exception 'not_a_member' using errcode = 'PT403';
  end if;
  update public.teachings
  set status = 'preparing', failure = null, wait_reason = null, retry_at = null, updated_at = now()
  where id = p_id and has_audio and note is null and status in ('failed', 'preparing');
  if not found then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  insert into public.jobs (teaching_id) values (p_id)
  on conflict (teaching_id) do update set next_run_at = now(), rounds = 0;
  perform public.wake_note_writer();
end
$$;

/* The first person to prove they own the project's email becomes the first admin. */
create function public.claim_ownership(p_user_id uuid, p_email text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  lock table public.members in exclusive mode;
  if exists (select 1 from public.members) then
    return false;
  end if;
  insert into public.members (user_id, email, role) values (p_user_id, lower(p_email), 'admin');
  return true;
end
$$;

/* Changes or removes a member, but never leaves the team without an admin. */
create function public.change_member(p_user_id uuid, p_role text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  lock table public.members in exclusive mode;
  if not exists (
    select 1 from public.members where role = 'admin' and user_id <> p_user_id
  ) and p_role is distinct from 'admin' then
    return false;
  end if;
  if p_role is null then
    delete from public.members where user_id = p_user_id;
  else
    update public.members set role = p_role where user_id = p_user_id;
  end if;
  return found;
end
$$;

/* Counts an attempt and says whether it is still within the hourly allowance. */
create function public.allow_attempt(p_source text, p_limit integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.sign_in_attempts where created_at < now() - interval '1 day';
  if (
    select count(*) from public.sign_in_attempts
    where source = p_source and created_at > now() - interval '1 hour'
  ) >= p_limit then
    return false;
  end if;
  insert into public.sign_in_attempts (source) values (p_source);
  return true;
end
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_member(), public.is_admin(), public.owns_teaching(text, text),
  public.save_note(text, integer, text, text, jsonb, text), public.report_problem(text, text),
  public.submit_teaching(text), public.retry_teaching(text)
  to authenticated;
grant execute on function
  public.claim_job(), public.start_request(text, jsonb, jsonb), public.read_request(bigint),
  public.claim_ownership(uuid, text), public.change_member(uuid, text),
  public.allow_attempt(text, integer)
  to service_role;

select cron.schedule('wake-note-writer', '10 seconds', 'select public.wake_note_writer()');
select cron.schedule(
  'tidy-up', '17 3 * * *',
  $$
    delete from cron.job_run_details where end_time < now() - interval '1 day';
    delete from public.problems where created_at < now() - interval '60 days';
  $$
);
