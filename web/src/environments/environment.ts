/**
 * Production: the cloud Supabase project. A publishable key is public by design (it only names the
 * project; RLS and the service decide what anyone may do), so it lives here, not in a secret.
 */
export const environment = {
  supabaseUrl: 'https://cvmelcofukynpefksgom.supabase.co',
  // Project Settings, API Keys, Publishable key.
  supabasePublishableKey: 'sb_publishable_xX7qyEBZvtoQy216QphogA_lgxBBo1N',
  /** Google is the way in. */
  googleSignIn: true,
  /** A password form for the local test user. Never in production: there only Google counts. */
  devSignIn: false,
  /** Hints for the developer (ports, settings) in error messages. */
  development: false,
};
