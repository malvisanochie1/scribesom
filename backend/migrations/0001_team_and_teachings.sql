-- The media team, their teachings and who may do what.

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique check (email = lower(email) and length(email) <= 254),
  name text not null default '' check (length(name) <= 120),
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

create table public.church (
  id boolean primary key default true check (id),
  name text not null default '' check (length(name) <= 120),
  usual_teacher text not null default '' check (length(usual_teacher) <= 120)
);
insert into public.church default values;

create table public.teachings (
  id text primary key check (id ~ '^teaching-[0-9]{13}(-[a-z0-9]{1,12})?$'),
  title text not null default '' check (length(title) <= 300),
  teacher text not null default '' check (length(teacher) <= 120),
  recorded_at timestamptz not null,
  source text not null check (source in ('microphone', 'upload')),
  duration_seconds numeric not null default 0 check (duration_seconds between 0 and 86400),
  -- One entry per uploaded part: {name, mimeType, startSeconds, durationSeconds}.
  clips jsonb not null default '[]' check (
    jsonb_typeof(clips) = 'array' and jsonb_array_length(clips) <= 400 and pg_column_size(clips) < 60000
  ),
  status text not null default 'uploading'
    check (status in ('uploading', 'preparing', 'ready', 'approved', 'failed')),
  progress jsonb,
  wait_reason text check (wait_reason in ('limit', 'busy', 'service')),
  retry_at timestamptz,
  failure text check (failure in ('no-speech', 'unreadable', 'missing-audio', 'unknown')),
  note jsonb check (note is null or (jsonb_typeof(note) = 'object' and pg_column_size(note) < 400000)),
  version integer not null default 1,
  has_audio boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teachings_recorded_at on public.teachings (recorded_at desc);
create index teachings_created_by on public.teachings (created_by, created_at);

create table public.problems (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  place text not null check (length(place) <= 200),
  detail text not null check (length(detail) <= 2000)
);
create index problems_created_at on public.problems (created_at desc);

-- Who is asking. Definer rights keep these from tripping over the rules they serve.
create function public.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members where user_id = (select auth.uid())) $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members where user_id = (select auth.uid()) and role = 'admin'
  )
$$;

create function public.owns_teaching(p_id text, p_status text default null) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teachings
    where id = p_id
      and created_by = (select auth.uid())
      and (p_status is null or status = p_status)
  )
$$;

alter table public.members enable row level security;
alter table public.church enable row level security;
alter table public.teachings enable row level security;
alter table public.problems enable row level security;

revoke all on public.members, public.church, public.teachings, public.problems
  from public, anon, authenticated;
grant all on public.members, public.church, public.teachings, public.problems to service_role;

grant select on public.members, public.church, public.teachings, public.problems to authenticated;
grant update (name, usual_teacher) on public.church to authenticated;
grant insert (id, title, teacher, recorded_at, source, duration_seconds, clips)
  on public.teachings to authenticated;
grant delete on public.teachings to authenticated;
grant delete on public.problems to authenticated;

create policy "members see the team" on public.members
  for select to authenticated using ((select public.is_member()));

create policy "members see the church" on public.church
  for select to authenticated using ((select public.is_member()));
create policy "admins change the church" on public.church
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "members see teachings" on public.teachings
  for select to authenticated using ((select public.is_member()));
create policy "members add teachings" on public.teachings
  for insert to authenticated
  with check (
    (select public.is_member()) and created_by = (select auth.uid()) and status = 'uploading'
  );
create policy "owners and admins delete teachings" on public.teachings
  for delete to authenticated
  using (
    (select public.is_admin())
    or ((select public.is_member()) and created_by = (select auth.uid()))
  );

create policy "admins see problems" on public.problems
  for select to authenticated using ((select public.is_admin()));
create policy "admins clear problems" on public.problems
  for delete to authenticated using ((select public.is_admin()));

-- A runaway phone or a stolen session must not use up the church's allowance.
create function public.limit_new_teachings() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (
    select count(*) from public.teachings
    where created_by = new.created_by and created_at > now() - interval '1 day'
  ) >= 40 then
    raise exception 'daily_limit' using errcode = 'PT429';
  end if;
  return new;
end
$$;
create trigger limit_new_teachings before insert on public.teachings
  for each row execute function public.limit_new_teachings();

/* Saves an edit only when nobody else changed the note in the meantime. */
create function public.save_note(
  p_id text,
  p_version integer,
  p_title text,
  p_teacher text,
  p_note jsonb,
  p_status text
) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  current public.teachings;
begin
  if not public.is_member() then
    raise exception 'not_a_member' using errcode = 'PT403';
  end if;
  if p_status not in ('ready', 'approved') or p_note is null then
    raise exception 'invalid_note' using errcode = 'PT400';
  end if;
  select * into current from public.teachings where id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  if current.version <> p_version or current.status = 'preparing' then
    raise exception 'changed_elsewhere' using errcode = 'PT409';
  end if;
  update public.teachings set
    title = p_title,
    teacher = p_teacher,
    note = p_note,
    status = p_status,
    failure = null,
    approved_by = case
      when p_status <> 'approved' then null
      when current.status = 'approved' then current.approved_by
      else auth.uid()
    end,
    version = version + 1,
    updated_at = now()
  where id = p_id;
  return p_version + 1;
end
$$;

/* Lets a phone report a fault to the admin, a limited number of times a day. */
create function public.report_problem(p_place text, p_detail text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_member() or (
    select count(*) from public.problems
    where user_id = auth.uid() and created_at > now() - interval '1 day'
  ) >= 60 then
    return;
  end if;
  insert into public.problems (user_id, place, detail)
  values (auth.uid(), left(p_place, 200), left(p_detail, 2000));
end
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_member(), public.is_admin(), public.owns_teaching(text, text),
  public.save_note(text, integer, text, text, jsonb, text), public.report_problem(text, text)
  to authenticated;

-- Recordings, private to the team.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'recordings', 'recordings', false, 26214400,
  array['audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/flac']
);

create policy "members hear recordings" on storage.objects
  for select to authenticated
  using (bucket_id = 'recordings' and (select public.is_member()));
create policy "owners upload recordings" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'recordings'
    and (select public.is_member())
    and public.owns_teaching(split_part(name, '/', 1), 'uploading')
  );
create policy "owners replace recordings" on storage.objects
  for update to authenticated
  using (bucket_id = 'recordings' and public.owns_teaching(split_part(name, '/', 1), 'uploading'))
  with check (bucket_id = 'recordings' and public.owns_teaching(split_part(name, '/', 1), 'uploading'));
create policy "owners and admins delete recordings" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'recordings'
    and ((select public.is_admin()) or public.owns_teaching(split_part(name, '/', 1)))
  );
