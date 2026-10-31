-- Who may use the AI service, and how much.
-- Only the packs service touches these, with the secret key (service_role).
-- Browsers and the app never do: RLS is on with no policies, and the quota
-- function can be called by service_role only.

-- Invite list. Adding a person is one row: no code, no deploy.
create table public.invites (
  email      text primary key check (email = lower(email)),  -- stored lowercase; the service lowercases before it looks up
  note       text,                                           -- who this is, for the people reading the table
  created_at timestamptz not null default now()
);

-- Requests per caller per day (UTC). The caller is a string the service chooses:
-- 'user:<uuid>' for a signed in user, 'app:ios' for the iPhone key.
-- The reserved caller '*' counts the whole system.
create table public.usage (
  caller   text not null,
  day      date not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (caller, day)
);

alter table public.invites enable row level security;
alter table public.usage   enable row level security;

revoke all on table public.invites, public.usage from anon, authenticated;

-- Checks both limits and counts the request, in one step.
-- Each UPDATE locks its row and rechecks the limit after any wait, so two
-- requests at the same moment cannot both take the last slot. Every call
-- locks the caller row first and the system row second, so concurrent calls
-- queue instead of deadlocking. A refused request is not counted.
create function public.consume_quota(caller_id text, caller_limit integer, system_limit integer)
returns table (allowed boolean, reason text, used integer, resets_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if caller_id = '*' then
    raise exception 'caller id * is reserved for the system total';
  end if;

  resets_at := ((today + 1)::timestamp) at time zone 'utc';

  insert into public.usage (caller, day) values (caller_id, today), ('*', today)
  on conflict (caller, day) do nothing;

  update public.usage u set requests = u.requests + 1
  where u.caller = caller_id and u.day = today and u.requests < caller_limit
  returning u.requests into used;

  if not found then
    select u.requests into used from public.usage u where u.caller = caller_id and u.day = today;
    allowed := false;
    reason := 'caller';
    return next;
    return;
  end if;

  update public.usage u set requests = u.requests + 1
  where u.caller = '*' and u.day = today and u.requests < system_limit;

  if not found then
    -- Give back the caller's slot; we still hold its row lock.
    update public.usage u set requests = u.requests - 1
    where u.caller = caller_id and u.day = today;
    used := used - 1;
    allowed := false;
    reason := 'system';
    return next;
    return;
  end if;

  allowed := true;
  return next;
end;
$$;

revoke execute on function public.consume_quota(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_quota(text, integer, integer) to service_role;
