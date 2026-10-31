/** Addresses and limits of the web app. Nothing here is a secret. */
export const config = {
  /** The packs service. In development `ng serve` proxies it to port 8001 (proxy.conf.json). */
  apiBaseUrl: '/api',
  /** The published catalog behind the CDN, the same files the iPhone app reads. */
  catalogBaseUrl: 'https://cvmelcofukynpefksgom.supabase.co/storage/v1/object/public/content/',
  /** Interface languages: English is built in, the others are files in public/i18n. */
  interfaceLocales: ['en', 'he', 'ru', 'it'],
  wordsPerRequest: 10,
  requestTimeoutMs: 60_000,
};
