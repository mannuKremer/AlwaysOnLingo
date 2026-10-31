/**
 * Production: the cloud Supabase project. A publishable key is public by design (it only names the
 * project; RLS and the service decide what anyone may do), so it lives here, not in a secret.
 */
export const environment = {
  supabaseUrl: 'https://cvmelcofukynpefksgom.supabase.co',
  // Filled with the project's publishable key (Settings, API Keys) when the site goes online.
  supabasePublishableKey: '',
  /** Google is the way in. */
  googleSignIn: true,
  /** A password form for the local test user. Never in production: there only Google counts. */
  devSignIn: false,
};
