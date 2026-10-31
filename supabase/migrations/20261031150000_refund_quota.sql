-- Gives one request back to a caller and to the system total, when the service counted it but could
-- not answer (the language model failed). Never below zero.
-- Same lock order as consume_quota, caller row first and system row second, so the two never deadlock.
create function public.refund_quota(caller_id text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if caller_id = '*' then
    raise exception 'caller id * is reserved for the system total';
  end if;

  update public.usage u set requests = u.requests - 1
  where u.caller = caller_id and u.day = today and u.requests > 0;

  update public.usage u set requests = u.requests - 1
  where u.caller = '*' and u.day = today and u.requests > 0;
end;
$$;

revoke execute on function public.refund_quota(text) from public, anon, authenticated;
grant execute on function public.refund_quota(text) to service_role;
