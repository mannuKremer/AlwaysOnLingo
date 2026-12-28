-- Long term memory: what the site remembers about a user across conversations (specs/003-long-term-memory).
-- First the words they said they know; facts about them come later, in a table of their own.
--
-- A memory belongs to the user, not to the conversation it came from, so nothing here points at one:
-- deleting a conversation leaves the memory, and the user deletes it in Site settings.
--
-- Its own schema, closed like `chat` and `lists`: the Data API does not expose it, and only the packs
-- service (the role packs_chat) may read and write it.

create schema memory;
revoke all on schema memory from public, anon, authenticated;

-- usage only: the service reads and writes rows, it never creates tables here.
grant usage on schema memory to packs_chat;

-- The switch. Memory is on by default, so a user without a row has it on.
create table memory.settings (
  owner      text primary key check (owner like 'user:%'),  -- the caller id of access.py
  enabled    boolean not null,
  updated_at timestamptz not null default now()  -- set by the service on every change
);

create table memory.known_words (
  id         uuid primary key default gen_random_uuid(),  -- names the row in an address, never the word
  owner      text not null check (owner like 'user:%'),
  target     text not null check (char_length(target) between 2 and 3),  -- the language the word is in
  word       text not null check (char_length(word) between 1 and 100),  -- as the user sees it
  -- What words are compared by: trimmed and case folded by the service, the same way as inside a
  -- conversation. Case folding may make a word longer (ß becomes ss), hence the higher limit.
  word_key   text not null check (char_length(word_key) between 1 and 300),
  created_at timestamptz not null default now(),
  -- A word is remembered once for each language. Its index also finds a user's words in a language.
  unique (owner, target, word_key)
);

grant select, insert, update, delete on memory.settings, memory.known_words to packs_chat;
