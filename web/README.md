# AlwaysOnLingo web

The web app: a chat where you describe a situation and get the words that matter for it, as cards.
It is also the workbench for the agentic work (workflows, LangGraph, several agents). See `CLAUDE.md`,
Roadmap, section 5, for the decisions behind it.

Angular (standalone components, signals), Tailwind with Angular CDK, `@angular/localize`.

## Run it

1. Start the local Supabase from the repository root: `supabase start` (Docker). The first time, or to start
   clean, `supabase db reset` applies the migrations and `supabase/seed.sql`, which creates an invited test user.
2. Start the packs service on port 8001 against it: in `services/packs/.env` set `SUPABASE_URL=http://127.0.0.1:54321`,
   `SUPABASE_SECRET_KEY` from `supabase status -o env` and `SIGN_IN_PROVIDERS=["google","email"]`, then
   `uv run python run.py`.
3. From `web`: `npm ci`, then `npm start`, open http://localhost:4200 and sign in with the local test user
   (its email and password are in `supabase/seed.sql`). Google is not set up locally.

`ng serve` proxies `/api` to port 8001 (`proxy.conf.json`), so there is no CORS and no secret in the browser.
The languages and the default track come from the published catalog on the CDN, like the iPhone app.

## Sign in

Supabase Auth (`@supabase/auth-js` only: the browser never reads tables), in `src/app/core/auth.ts`.
Production signs in with Google; development (`ng serve`) uses the local Supabase and shows only a password form for
the test user, because Google is not set up locally (the button would only reach "provider is not enabled"). The addresses and the publishable key (public by design) are in `src/environments/`.

- `authInterceptor` adds `Authorization: Bearer <access token>` to requests to `/api`, never to the CDN.
- The guards ask `GET /api/me` once after sign in: 403 shows the not invited page.
- The service decides everything; the browser only follows its answers: 401 signs out, 403 shows the not invited
  page, 429 says when the quota renews (from `Retry-After`).

## Online

https://alwaysonlingo.web.app, on Firebase Hosting (`firebase.json`, `.firebaserc`). A merge to main that changes
`web/` deploys the tested build by itself (the `Web` workflow); Run workflow does the same by hand. Firebase sends every
path to `index.html` and `/api/**` to the packs service on Cloud Run, so the site calls `/api` exactly as in
development. To try the production build with Firebase's headers locally: `npm run build`, then
`npx firebase-tools@14 emulators:start --only hosting` and open http://localhost:5050 (port 5000 is taken by AirPlay
on macOS; `/api` is not forwarded there).

`/privacy` says what is kept and sent; it is open to everyone and linked from the sign in page.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End to end tests (Playwright) against `ng serve`, with the service and the CDN replaced by fixtures |
| `npm run lint`, `npm run format` | ESLint and Prettier (single quotes) |
| `npm run api:types` | Regenerates `src/app/api/schema.ts` from the service's OpenAPI. Run it after changing the Pydantic models; CI fails when it is out of date |
| `npm run i18n:extract` | Writes every interface text to `src/locale/messages.json` |

## Translations

Every interface text is marked (`i18n` in templates, `$localize` in code) with a stable id. English is built in.
To add a language, copy `src/locale/messages.json` to `public/i18n/<locale>.json`, translate the values and add
`"direction": "rtl"` or `"ltr"`. `src/i18n.ts` loads it before the app starts; changing the language reloads the page.
