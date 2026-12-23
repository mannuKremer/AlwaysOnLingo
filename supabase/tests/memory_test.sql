-- The memory schema: hidden from the Data API roles, open to packs_chat only. Run with `supabase test db`.
-- Everything runs in one transaction and is rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

select has_schema('memory');
select has_table('memory', 'settings', 'the settings table exists');
select has_table('memory', 'known_words', 'the known words table exists');

-- Strangers (anon) and signed in users (authenticated) cannot even see the schema.
select ok(not has_schema_privilege('anon', 'memory', 'usage'), 'anon cannot use the memory schema');
select ok(not has_schema_privilege('authenticated', 'memory', 'usage'), 'authenticated cannot use it');
select ok(not has_table_privilege('anon', 'memory.known_words', 'select'), 'anon cannot read known words');
select ok(
  not has_table_privilege('authenticated', 'memory.known_words', 'select'),
  'authenticated cannot read known words'
);
select ok(not has_table_privilege('anon', 'memory.settings', 'select'), 'anon cannot read settings');
select ok(
  not has_table_privilege('authenticated', 'memory.settings', 'select'),
  'authenticated cannot read settings'
);

-- packs_chat reads and writes rows, and creates nothing. One check for each privilege: a list of them in
-- has_table_privilege is true when ANY of them is granted.
select ok(has_schema_privilege('packs_chat', 'memory', 'usage'), 'packs_chat may use the schema');
select ok(
  (select bool_and(has_table_privilege('packs_chat', 'memory.known_words', p))
   from unnest(array['select', 'insert', 'update', 'delete']) as p),
  'packs_chat may read and write known words'
);
select ok(
  (select bool_and(has_table_privilege('packs_chat', 'memory.settings', p))
   from unnest(array['select', 'insert', 'update', 'delete']) as p),
  'packs_chat may read and write settings'
);
select ok(not has_schema_privilege('packs_chat', 'memory', 'create'), 'packs_chat cannot create tables here');

-- Known words (as postgres: pgTAP lives in a schema packs_chat cannot use).
select lives_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('user:a', 'ru', 'Кофе', 'кофе') $$,
  'a user can have a known word'
);
select throws_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('user:a', 'ru', 'кофе', 'кофе') $$,
  '23505', null, 'the same word in the same language is remembered once'
);
select lives_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('user:a', 'uk', 'кофе', 'кофе') $$,
  'the same spelling in another language is another word'
);
select lives_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('user:b', 'ru', 'кофе', 'кофе') $$,
  'another user may know the same word'
);
select throws_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('app:ios', 'ru', 'чай', 'чай') $$,
  '23514', null, 'only a signed in user has known words'
);
select throws_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('user:a', 'russian', 'чай', 'чай') $$,
  '23514', null, 'a language is a code'
);
select throws_ok(
  $$ insert into memory.known_words (owner, target, word, word_key) values ('user:a', 'ru', '', '') $$,
  '23514', null, 'a word is never empty'
);
select throws_ok(
  $$ insert into memory.known_words (owner, target, word, word_key)
     values ('user:a', 'ru', repeat('a', 101), 'a') $$,
  '23514', null, 'a word is at most 100 characters'
);

-- The switch.
select lives_ok(
  $$ insert into memory.settings (owner, enabled) values ('user:a', false) $$,
  'a user can turn memory off'
);
select throws_ok(
  $$ insert into memory.settings (owner, enabled) values ('user:a', true) $$,
  '23505', null, 'a user has one switch'
);
select throws_ok(
  $$ insert into memory.settings (owner, enabled) values ('app:ios', true) $$,
  '23514', null, 'only a signed in user has settings'
);

select * from finish();
rollback;
