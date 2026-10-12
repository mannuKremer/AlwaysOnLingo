-- Content catalog for AlwaysOnLingo.
-- Concepts are meanings; forms are how a concept is written in one language.
-- Nothing in the schema assumes a specific language: a new language is a new row in `languages`.

create table public.languages (
  code          text primary key,              -- BCP 47 style code, e.g. 'en', 'ru', 'he'
  native_name   text not null,                 -- name in the language itself
  english_name  text not null,
  is_rtl        boolean not null default false,
  speech_locale text not null,                 -- locale for text to speech, e.g. 'ru-RU'
  created_at    timestamptz not null default now()
);

create table public.concepts (
  id         text primary key,                 -- stable id, never changes once published
  rank       integer not null,                 -- frequency order, lower is more common
  level      smallint check (level between 1 and 3),  -- 1 basic, 2 intermediate, 3 advanced
  category   text,
  owner_id   uuid references auth.users (id) on delete cascade,  -- null: public catalog; set: a user's private word
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index concepts_rank_idx  on public.concepts (rank);
create index concepts_owner_idx on public.concepts (owner_id);

create type public.form_status as enum ('draft', 'review', 'approved');

create table public.forms (
  concept_id       text not null references public.concepts (id) on delete cascade,
  language_code    text not null references public.languages (code),
  text             text not null,
  transliterations jsonb not null default '{}'::jsonb,  -- keyed by helper language code
  status           public.form_status not null default 'draft',
  source           text not null default 'manual',      -- where the form came from: seed, manual, import, ai
  updated_at       timestamptz not null default now(),
  primary key (concept_id, language_code)
);

create index forms_language_status_idx on public.forms (language_code, status);

-- Small key value store for content wide settings, e.g. the default track.
create table public.app_config (
  key   text primary key,
  value jsonb not null
);

-- One row per published content file. The version is what the app compares.
create table public.publications (
  version       integer generated always as identity primary key,
  published_at  timestamptz not null default now(),
  concept_count integer not null,
  sha256        text not null,
  path          text not null
);

-- Keep updated_at honest.
create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger concepts_touch before update on public.concepts
  for each row execute function public.touch_updated_at();
create trigger forms_touch before update on public.forms
  for each row execute function public.touch_updated_at();

-- Locked by default. The app never reads these tables directly; it downloads the published file.
-- The publish and import scripts use the secret key, which bypasses RLS.
alter table public.languages    enable row level security;
alter table public.concepts     enable row level security;
alter table public.forms        enable row level security;
alter table public.app_config   enable row level security;
alter table public.publications enable row level security;

-- Public bucket for published content files, served through the CDN.
insert into storage.buckets (id, name, public)
values ('content', 'content', true)
on conflict (id) do nothing;
