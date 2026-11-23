-- The chat schema: hidden from the Data API roles, open to packs_chat only. Run with `supabase test db`.
-- Everything runs in one transaction and is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

select has_schema('chat');
select has_table('chat', 'conversations', 'the conversations table exists');
select has_role('packs_chat');

-- Strangers (anon) and signed in users (authenticated) cannot even see the schema.
select ok(not has_schema_privilege('anon', 'chat', 'usage'), 'anon cannot use the chat schema');
select ok(not has_schema_privilege('authenticated', 'chat', 'usage'), 'authenticated cannot use it');
select ok(not has_table_privilege('anon', 'chat.conversations', 'select'), 'anon cannot read conversations');
select ok(
  not has_table_privilege('authenticated', 'chat.conversations', 'select'),
  'authenticated cannot read conversations'
);

-- packs_chat may work in its schema, and only there.
select ok(has_schema_privilege('packs_chat', 'chat', 'create'), 'packs_chat may create tables (setup)');
select ok(
  has_table_privilege('packs_chat', 'chat.conversations', 'select, insert, update, delete'),
  'packs_chat may read and write conversations'
);
select ok(not has_table_privilege('packs_chat', 'public.invites', 'select'), 'packs_chat cannot read invites');
select ok(not has_table_privilege('packs_chat', 'public.usage', 'select'), 'packs_chat cannot read usage');

-- The rows themselves (packs_chat's right to insert is checked above; pgTAP itself lives in a schema
-- packs_chat cannot use, so these run as postgres).
select lives_ok(
  $$ insert into chat.conversations (owner, target, helper) values ('user:a', 'it', 'he') $$,
  'a user can start a conversation'
);
select throws_ok(
  $$ insert into chat.conversations (owner, target, helper) values ('app:ios', 'it', 'he') $$,
  '23514', null, 'only a signed in user can own a conversation'
);
select throws_ok(
  $$ insert into chat.conversations (owner, target, helper) values ('user:a', 'it', 'it') $$,
  '23514', null, 'target and helper must differ'
);

-- Titles: none at first, at most 80 characters, and never empty.
select has_column('chat', 'conversations', 'title', 'a conversation may have a title');
select is(
  (select title from chat.conversations where owner = 'user:a'), null, 'a new conversation has no title'
);
select throws_ok(
  $$ update chat.conversations set title = repeat('x', 81) where owner = 'user:a' $$,
  '23514', null, 'a title has at most 80 characters'
);
select throws_ok(
  $$ update chat.conversations set title = '' where owner = 'user:a' $$,
  '23514', null, 'a title is never empty'
);

select * from finish();
rollback;
