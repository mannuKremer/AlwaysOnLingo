-- Conversations of the web chat (the packs service, LangGraph with its Postgres checkpointer).
--
-- Everything lives in its own schema, `chat`, which the Data API (PostgREST) does not expose: only
-- `public` and `graphql_public` are. So no table here, ours or one LangGraph creates later, can be read
-- with the publishable key, even if someone forgets to lock it.
--
-- The packs service connects directly to Postgres as `packs_chat`, a role that may use this schema and
-- nothing else. Its password is never in the repository: set it once by hand in each database with
--   alter role packs_chat with password '...';
-- (locally, seed.sql does it).

create schema chat;
-- Strangers and signed in users of the Data API get nothing, even if the schema is exposed one day.
revoke all on schema chat from public, anon, authenticated;

-- A role is shared by the whole Postgres cluster, so create it only once.
do $$
begin
  if not exists (select from pg_roles where rolname = 'packs_chat') then
    create role packs_chat with login;
  end if;
end
$$;

-- In Supabase, postgres is not a superuser: membership lets it manage the role (set its password,
-- act as it in tests).
grant packs_chat to postgres;

-- usage: may see the schema; create: LangGraph's setup() creates its own tables in it.
grant usage, create on schema chat to packs_chat;
-- Unqualified names (LangGraph's tables) resolve to, and are created in, this schema.
alter role packs_chat set search_path = chat;

-- Who owns each conversation. The id is also LangGraph's thread_id and the web address /c/<id>.
-- The checkpointer knows nothing about users: the service checks this table before every turn.
create table chat.conversations (
  id         uuid primary key default gen_random_uuid(),
  owner      text not null check (owner like 'user:%'),  -- the caller id of access.py: 'user:<uuid>'
  target     text not null check (char_length(target) between 2 and 3),  -- fixed for the conversation
  helper     text not null check (char_length(helper) between 2 and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),  -- set by the service after every turn
  check (target <> helper)
);

-- A user's conversations, newest first (for the list of conversations, a later step).
create index conversations_owner_idx on chat.conversations (owner, updated_at desc);

grant select, insert, update, delete on chat.conversations to packs_chat;
