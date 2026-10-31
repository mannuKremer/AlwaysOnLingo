-- Invite list, usage and consume_quota. Run with `supabase test db`.
-- Everything runs in one transaction and is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Start from an empty count, whatever the local database holds; the rollback at the end restores it.
delete from public.usage;

-- Two limits: 2 per caller, 3 for the whole system.
select results_eq(
  $$ select allowed, reason, used from public.consume_quota('user:a', 2, 3) $$,
  $$ values (true, null::text, 1) $$,
  'first request is allowed and counted'
);
select results_eq(
  $$ select allowed, reason, used from public.consume_quota('user:a', 2, 3) $$,
  $$ values (true, null::text, 2) $$,
  'second request is allowed'
);
select results_eq(
  $$ select allowed, reason, used from public.consume_quota('user:a', 2, 3) $$,
  $$ values (false, 'caller', 2) $$,
  'third request is refused by the caller limit'
);
select is(
  (select requests from public.usage where caller = 'user:a' and day = (now() at time zone 'utc')::date),
  2,
  'a refused request is not counted'
);
select results_eq(
  $$ select allowed, reason, used from public.consume_quota('user:b', 2, 3) $$,
  $$ values (true, null::text, 1) $$,
  'another caller has its own count'
);
select results_eq(
  $$ select allowed, reason, used from public.consume_quota('user:c', 2, 3) $$,
  $$ values (false, 'system', 0) $$,
  'the system limit refuses a caller under its own limit'
);
select is(
  (select requests from public.usage where caller = 'user:c' and day = (now() at time zone 'utc')::date),
  0,
  'a request refused by the system limit gives back the caller slot'
);
select is(
  (select requests from public.usage where caller = '*' and day = (now() at time zone 'utc')::date),
  3,
  'the system row counts every allowed request'
);

-- A new day starts from zero.
delete from public.usage;
insert into public.usage (caller, day, requests) values
  ('user:a', (now() at time zone 'utc')::date - 1, 50),
  ('*',      (now() at time zone 'utc')::date - 1, 500);
select results_eq(
  $$ select allowed, used from public.consume_quota('user:a', 2, 3) $$,
  $$ values (true, 1) $$,
  'yesterday does not count'
);
select is(
  (select resets_at from public.consume_quota('user:a', 2, 3)),
  ((((now() at time zone 'utc')::date + 1)::timestamp) at time zone 'utc'),
  'the quota renews at the next midnight UTC'
);
select throws_ok(
  $$ select * from public.consume_quota('*', 2, 3) $$,
  'P0001',
  'caller id * is reserved for the system total',
  'the system caller cannot be used as a caller'
);

-- Invites are stored lowercase.
select lives_ok(
  $$ insert into public.invites (email, note) values ('someone@example.com', 'test') $$,
  'a lowercase email can be invited'
);
select throws_ok(
  $$ insert into public.invites (email) values ('Someone@Example.com') $$,
  '23514',
  null,
  'a mixed case email is refused'
);

-- A refund gives the request back to the caller and to the system, never below zero.
delete from public.usage;
do $$ begin
  perform public.consume_quota('user:r', 5, 10);
  perform public.consume_quota('user:r', 5, 10);
end $$;
select lives_ok($$ select public.refund_quota('user:r') $$, 'a refund runs');
select results_eq(
  $$ select caller, requests from public.usage order by caller $$,
  $$ values ('*', 1), ('user:r', 1) $$,
  'a refund takes one request off the caller and the system'
);
do $$ begin
  perform public.refund_quota('user:r');
  perform public.refund_quota('user:r');
end $$;
select results_eq(
  $$ select caller, requests from public.usage order by caller $$,
  $$ values ('*', 0), ('user:r', 0) $$,
  'a refund never goes below zero'
);
select throws_ok(
  $$ select public.refund_quota('*') $$,
  'P0001',
  'caller id * is reserved for the system total',
  'the system caller cannot be refunded directly'
);

-- Only the service may read, write or call any of it.
set local role anon;
select throws_ok($$ select * from public.invites $$, '42501', null, 'anon cannot read invites');
select throws_ok($$ select * from public.usage $$, '42501', null, 'anon cannot read usage');
select throws_ok($$ select * from public.consume_quota('user:x', 2, 3) $$, '42501', null, 'anon cannot call consume_quota');
select throws_ok($$ select public.refund_quota('user:x') $$, '42501', null, 'anon cannot call refund_quota');
reset role;

set local role authenticated;
select throws_ok($$ select * from public.invites $$, '42501', null, 'a signed in user cannot read invites');
select throws_ok($$ select * from public.consume_quota('user:x', 2, 3) $$, '42501', null, 'a signed in user cannot call consume_quota');
reset role;

set local role service_role;
select lives_ok($$ select * from public.consume_quota('user:x', 2, 100) $$, 'the service can call consume_quota');
reset role;

select * from finish();
rollback;
