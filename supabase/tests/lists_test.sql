-- The lists schema: hidden from the Data API roles, open to packs_chat only. Run with `supabase test db`.
-- Everything runs in one transaction and is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

select has_schema('lists');
select has_table('lists', 'lists', 'the lists table exists');
select has_table('lists', 'list_words', 'the list words table exists');

-- Strangers (anon) and signed in users (authenticated) cannot even see the schema.
select ok(not has_schema_privilege('anon', 'lists', 'usage'), 'anon cannot use the lists schema');
select ok(not has_schema_privilege('authenticated', 'lists', 'usage'), 'authenticated cannot use it');
select ok(not has_table_privilege('anon', 'lists.lists', 'select'), 'anon cannot read lists');
select ok(
  not has_table_privilege('authenticated', 'lists.list_words', 'select'),
  'authenticated cannot read list words'
);

-- packs_chat reads and writes rows, and creates nothing.
select ok(
  has_table_privilege('packs_chat', 'lists.lists', 'select, insert, update, delete'),
  'packs_chat may read and write lists'
);
select ok(
  has_table_privilege('packs_chat', 'lists.list_words', 'select, insert, update, delete'),
  'packs_chat may read and write list words'
);
select ok(not has_schema_privilege('packs_chat', 'lists', 'create'), 'packs_chat cannot create tables here');

-- The rows (as postgres: pgTAP lives in a schema packs_chat cannot use).
insert into chat.conversations (id, owner, target, helper)
values ('00000000-0000-0000-0000-00000000000c', 'user:a', 'it', 'he');

select lives_ok(
  $$ insert into lists.lists (id, owner, title, target, helper, conversation_id)
     values ('00000000-0000-0000-0000-0000000000a1', 'user:a', 'A café in Rome', 'it', 'he',
             '00000000-0000-0000-0000-00000000000c') $$,
  'a user can save a saved from a conversation'
);
select throws_ok(
  $$ insert into lists.lists (owner, title, target, helper) values ('app:ios', 'x', 'it', 'he') $$,
  '23514', null, 'only a signed in user can own a list'
);
select throws_ok(
  $$ insert into lists.lists (owner, title, target, helper) values ('user:a', '', 'it', 'he') $$,
  '23514', null, 'a title is never empty'
);
select throws_ok(
  $$ insert into lists.lists (owner, title, target, helper, conversation_id)
     values ('user:a', 'again', 'it', 'he', '00000000-0000-0000-0000-00000000000c') $$,
  '23505', null, 'a conversation has at most one list'
);

-- Items: a catalog word and a generated one (no concept), in order; a level outside 1 to 3 is refused.
select lives_ok(
  $$ insert into lists.list_words (list_id, position, concept_id, word, translation, level, verified)
     values ('00000000-0000-0000-0000-0000000000a1', 0, 'coffee', 'caffè', 'קפה', 1, true),
            ('00000000-0000-0000-0000-0000000000a1', 1, null, 'cornetto', 'קרואסון', 1, false) $$,
  'words keep catalog and generated words'
);
select throws_ok(
  $$ insert into lists.list_words (list_id, position, word, translation, level, verified)
     values ('00000000-0000-0000-0000-0000000000a1', 2, 'conto', 'חשבון', 4, false) $$,
  '23514', null, 'a level is 1 to 3'
);

-- One list per user on the Lock Screen; another user's list does not count.
insert into lists.lists (id, owner, title, target, helper, on_lock_screen)
values ('00000000-0000-0000-0000-0000000000a2', 'user:a', 'Doctor', 'ru', 'he', true),
       ('00000000-0000-0000-0000-0000000000b1', 'user:b', 'Work', 'en', 'he', true);
select throws_ok(
  $$ update lists.lists set on_lock_screen = true where id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23505', null, 'a user has at most one list on the Lock Screen'
);
-- A unique index is checked row by row, so one update that turns a1 on and a2 off may hit a1 first and
-- fail. Moving the Lock Screen is two statements, in this order (the service runs them in a transaction).
select throws_ok(
  $$ update lists.lists set on_lock_screen = (id = '00000000-0000-0000-0000-0000000000a1')
     where owner = 'user:a' $$,
  '23505', null, 'one update that turns one on and the other off is refused'
);
select lives_ok(
  $$ update lists.lists set on_lock_screen = false where owner = 'user:a' and on_lock_screen;
     update lists.lists set on_lock_screen = true where id = '00000000-0000-0000-0000-0000000000a1' $$,
  'turning the old one off first, then the new one on, works'
);

-- Deleting the conversation keeps the list; deleting the list deletes its words.
delete from chat.conversations where id = '00000000-0000-0000-0000-00000000000c';
select is(
  (select conversation_id from lists.lists where id = '00000000-0000-0000-0000-0000000000a1'),
  null, 'a list outlives its conversation'
);
select is(
  (select count(*)::int from lists.list_words where list_id = '00000000-0000-0000-0000-0000000000a1'),
  2, 'its words are still there'
);
delete from lists.lists where id = '00000000-0000-0000-0000-0000000000a1';
select is(
  (select count(*)::int from lists.list_words where list_id = '00000000-0000-0000-0000-0000000000a1'),
  0, 'deleting a list deletes its words'
);

select * from finish();
rollback;
