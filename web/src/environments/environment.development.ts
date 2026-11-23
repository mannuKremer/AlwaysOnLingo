/**
 * Development (`ng serve`): the local Supabase from `supabase start`. Its publishable key is the
 * same on every machine and opens nothing outside it.
 */
export const environment = {
  supabaseUrl: 'http://127.0.0.1:54321',
  supabasePublishableKey: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
  /** Google is not set up in the local Supabase (it answers "provider is not enabled"), so no button. */
  googleSignIn: false,
  /** The local test user from supabase/seed.sql signs in with a password. */
  devSignIn: true,
  /** Hints for the developer (ports, settings) in error messages. */
  development: true,
};
