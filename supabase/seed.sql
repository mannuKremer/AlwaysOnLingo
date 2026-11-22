-- Local development only: `supabase db reset` runs this after the migrations; the cloud project never does.
-- A test user who signs in with a password (the web app's development form) and is invited.
-- The packs service accepts a password user only with SIGN_IN_PROVIDERS=["google","email"].

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
) values (
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-4111-8111-111111111111',
  'authenticated', 'authenticated',
  'tester@alwaysonlingo.test',
  extensions.crypt('local-test-password', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
  '', '', '', ''
) on conflict do nothing;

insert into auth.identities (
  provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
) values (
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  '{"sub": "11111111-1111-4111-8111-111111111111", "email": "tester@alwaysonlingo.test", "email_verified": true}',
  'email', now(), now(), now()
) on conflict do nothing;

insert into public.invites (email, note)
values ('tester@alwaysonlingo.test', 'local test user')
on conflict (email) do nothxing;

-- The packs service's own database role (migration 20261121120000_chat), with a local only password.
-- In the cloud the password is set by hand and lives only in Secret Manager.
alter role packs_chat with password 'local-chat-password';
