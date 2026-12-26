-- An overloaded model is given up on sooner, so the next one gets its turn.

create or replace function public.start_request(p_url text, p_headers jsonb, p_body jsonb)
returns bigint
language sql security definer set search_path = ''
as $$
  select net.http_post(
    url := p_url, headers := p_headers, body := p_body, timeout_milliseconds := 200000
  )
$$;
