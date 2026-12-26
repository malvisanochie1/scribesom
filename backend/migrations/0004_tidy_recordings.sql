-- The free storage is small, so the server's copies of old recordings are cleared.
-- Notes stay for good, and the phone that made a recording keeps its own copy.

create function public.tidy_recordings() returns void
language sql security definer set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'note_writer_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'worker_secret')
    ),
    body := '{"task": "tidy"}'::jsonb,
    timeout_milliseconds := 60000
  )
$$;
revoke execute on function public.tidy_recordings() from public, anon, authenticated;

select cron.schedule('tidy-recordings', '37 3 * * *', 'select public.tidy_recordings()');
