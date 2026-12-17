-- Lists of words saved from a conversation of the web chat ("My lists" in the interface).
--
-- A list is a snapshot: saving copies the conversation's list at that moment, and later turns change
-- nothing until the user saves again. Each word keeps its own copy of the word, so a list can be shown
-- without the catalog (later on the iPhone) and a fix in the catalog never changes a saved list quietly.
--
-- Its own schema, closed like `chat`: the Data API does not expose it, and only the packs service
-- (the role packs_chat) may read and write it. A list outlives its conversation, so it is not part of
-- the chat's schema.

create schema lists;
revoke all on schema lists from public, anon, authenticated;

-- usage only: the service reads and writes rows, it never creates tables here.
grant usage on schema lists to packs_chat;

create table lists.lists (
  id              uuid primary key default gen_random_uuid(),
  owner           text not null check (owner like 'user:%'),  -- the caller id of access.py
  title           text not null check (char_length(title) between 1 and 80),
  target          text not null check (char_length(target) between 2 and 3),
  helper          text not null check (char_length(helper) between 2 and 3),
  -- The conversation it was saved from: at most one list per conversation, and saving again replaces
  -- the words. Deleting the conversation keeps the list (the link becomes null).
  conversation_id uuid unique references chat.conversations (id) on delete set null,
  on_lock_screen  boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),  -- set by the service on every save or rename
  check (target <> helper)
);

-- My lists, newest first.
create index lists_owner_idx on lists.lists (owner, updated_at desc);

-- At most one list per user on the Lock Screen. A partial index: only rows where on_lock_screen is
-- true are in it, so the unique rule applies to them alone, and any number of lists may be off.
create unique index lists_one_on_lock_screen on lists.lists (owner) where on_lock_screen;

create table lists.list_words (
  list_id         uuid not null references lists.lists (id) on delete cascade,
  position        smallint not null check (position >= 0),  -- the order of the conversation's list
  concept_id      text,  -- null for a word the model generated (no concept in the catalog)
  word            text not null check (char_length(word) between 1 and 100),
  translation     text not null check (char_length(translation) between 1 and 100),
  transliteration text,
  level           smallint not null check (level between 1 and 3),
  verified        boolean not null,  -- from the reviewed catalog, or generated
  reason          text not null default '',
  primary key (list_id, position)
);

grant select, insert, update, delete on lists.lists, lists.list_words to packs_chat;
