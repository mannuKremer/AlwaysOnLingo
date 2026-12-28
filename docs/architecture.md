# Architecture

Data model, where code runs, and the stack. `docs/architecture.html` is the illustrated version.

## Data Model and Content Flow

- Language: a language code (`he`, `en`, `ru`, `it`), native and English name, text direction, speech locale.
- Concept: stable id (never changed once shipped), rank, level, category, owner (null for the shared catalog), and forms.
- Form: text, transliterations keyed by helper language, status (`draft`, `review`, `approved`), source (`seed`, `claude`, `psychomannu`, ...).
- Track: target plus helper language code.
- Reserved for later: exposure records keyed by concept AND target language, gender or article, example sentence.

How content flows:

1. Supabase (Postgres, RLS on) is the source of truth.
2. The content pipeline writes to it: `add` for TSV batches in `content-pipeline/data/`, `import-pairs` for bilingual CSV lists in `content-pipeline/data/imports/` (ignored by git, since a list may belong to someone else). `add` never overwrites: for an id that already exists it adds only the missing languages, and then the concept takes the file's level and category; a concept that already has every language in the file is left untouched.
3. `publish` builds a file from approved forms only and uploads an immutable `concepts/v<N>.json` (cached a year) and a small `manifest.json` (cached 60 seconds) to a public Storage bucket behind the CDN. It skips when nothing changed.
4. The app downloads newer versions itself. `npm run release` also refreshes the copy bundled in LingoCore, the offline fallback.

Current content: about 5000 concepts. About 1600 everyday words in all four languages (about 300 basic, 900 intermediate, 400 advanced; the batch of October 14 was written by Claude and not yet reviewed by native speakers) and about 3400 psychometric words in English and Hebrew only (category `psychometric`, level 3). Words that were on both lists live once: the psychometric concept was completed with Italian and Russian and took the everyday level and category.

## Architecture

One repository, several places where code runs. A repository is where code lives; where it runs is decided per folder.

- Clients: the iPhone app (Swift), later a web app (TypeScript) and an Android app (Kotlin). Clients hold no secrets and no business logic beyond display; whatever decides (which words fit a request, how a translation is checked, how progress is counted) is written once on the server.
- Supabase: Postgres (catalog, packs, users, later pgvector), Auth, Storage behind the CDN. Clients read their own data directly, protected by RLS.
- Services (`services/<name>/`, Python, FastAPI): one folder per service, named after its job. The first is `services/packs`: text in, a list of words out. Split a new service only for a real reason (different scaling, deploy rhythm or language); until then one service grows modules. The packs service calls the model (through OpenRouter with LangChain when `OPENROUTER_API_KEY` is set, Gemini directly as the fallback; chosen once in `llm.py`, behind one generic `StructuredModel[T]` that each feature names for its own answer: `Suggester`, `LookDesigner`, `ChatModel`), retrieves from the catalog, writes packs to Postgres, and checks the Supabase user token on every request. Runs as a container on Google Cloud Run (project `alwaysonlingo`, region `europe-west1`, scales to zero, at most 2 instances). Supabase Edge Functions only run TypeScript, so they are not the home of the AI logic.
- One contract: request and response shapes are defined once as Pydantic models in the service (published as OpenAPI); the web app, Swift and Kotlin models follow it.
- Long requests: generating a pack can take tens of seconds, so a request creates a job row and the client is told when it is ready, instead of waiting on an open connection.
- Cost protection: every Claude call costs money. No AI endpoint is open to the public web without a signed in user and a per user quota.
- Everything as code: the services, their prompts, its evals, the database migrations and the deployment workflows live in this repository and deploy from GitHub Actions after merge. Secrets (Claude API key and others) live only in GitHub Secrets and the hosting platform.
- Two Supabase projects once anything writes: development and production.

## Technical Stack

- SwiftUI, WidgetKit, ActivityKit, BackgroundTasks. iOS 26.5, Xcode 26.
- Local Swift package `LingoCore` shared by the app and the widget extension (iOS 17, watchOS 10, macOS 14).
- App Group `group.com.mannukremer.AlwaysOnLingo` (Dev: `group.com.mannukremer.AlwaysOnLingo.dev`). Bundle id `com.mannukremer.AlwaysOnLingo` (Dev: `com.mannukremer.AlwaysOnLingo.dev`). Never hardcode either in code; LingoCore reads them from Info.plist.
- One server for both variants for now: the app only reads published content. A separate Supabase project for development comes when the app starts writing (packs, accounts, AI functions).
- Supabase: Postgres, Auth (Google sign in for the web app), Storage behind a CDN. Later pgvector.
- Services: Python 3.12, FastAPI, Pydantic, LangGraph (with `langgraph-checkpoint-postgres` and psycopg 3), uv for dependencies (`uv.lock` committed), ruff, pytest. Models through OpenRouter with LangChain (`langchain-openai`, `ChatOpenAI` with OpenRouter's `base_url`, structured output with `with_structured_output(..., method="json_schema")`); `LLM_MODEL` is a model or a preset (`@preset/<name>`, locally `@preset/lingo`) that supports structured output. Gemini through the google-genai SDK stays as the fallback, used only when there is no OpenRouter key. Web search through Tavily (its HTTP API with httpx, no SDK). LangSmith tracing. Deployed as a container (`services/packs/Dockerfile`) to Cloud Run from GitHub Actions after a merge to main.
- Hosting: Firebase Hosting for the web app (`alwaysonlingo.web.app`), with `/api` rewritten to Cloud Run.
- Web app: Angular 21 (standalone, zoneless, signals), Tailwind 4, Angular CDK, `@angular/localize`, `@supabase/auth-js` (sign in only, the browser reads no tables), Vitest, Playwright, ESLint and Prettier. npm 11 for installs (npm 10.9 fails to resolve this tree; `npm ci` from the lockfile works with either).
- Content pipeline: Node, TypeScript, tsx, supabase-js.
- GitHub Actions for tests, publishing and release tags. Xcode Cloud for app builds and TestFlight.
- Apple Developer Program (paid, active since October 2026): TestFlight, push, Sign in with Apple.
- No third party dependencies in the app unless clearly justified.

## Repository Map

- `AlwaysOnLingo/` the iPhone app
- `AlwaysOnLingoWidget/` the widget extension: Word Widget, Lock Screen Card, shared design (`WordCardView`, `Palette`)
- `LingoCore/` local Swift package: models, content store, rotation, search, sync, settings; tests with Swift Testing (`swift test`)
- `content-pipeline/` Node and TypeScript: `add`, `import-pairs`, `check`, `publish`
- `supabase/` config, migrations, `seed.sql` (local only: an invited test user who signs in with a password) and database tests (`tests/`: pgTAP with `supabase test db`, and `quota_race.sh` for concurrent requests). Locally: `supabase db start` (Docker), then the tests
- `.github/workflows/` CI, publishing, deploys and release tags
- `infra/` one time cloud setup as scripts: `setup-github-deploy.sh` lets GitHub Actions deploy without a stored Google key (Workload Identity Federation)
- `ci_scripts/` scripts Xcode Cloud runs during a build: `ci_pre_xcodebuild.sh` writes the packs API key into Info.plist from a workflow secret
- `README.md` the public face of the repo: what it is, architecture, how to run
- `services/packs/` the packs service (Python, FastAPI, uv): `POST /suggest` turns text into words, matched against the catalog; `POST /transcriptions` (`transcribe.py`) turns a voice recording into text and keeps nothing of it; `POST /look` (`look.py`) designs the web app's look and corrects it for contrast; `/conversations` (`chat.py`, `conversations.py`, `routes/chat.py`) is the web chat with memory and its history (list, rename, delete), with web research before each answer (`research.py`, `search.py`); its turns stream as AG-UI runs (`chat_events.py`, `ag-ui-protocol`), the model's answer read as partial JSON while it is written; `/lists` (`lists.py`, `list_store.py`, `routes/lists.py`) saves a conversation's list and lists, renames, moves to the Lock Screen and deletes the saved lists; `/memory` (`memory.py`, `memory_store.py`, `routes/memory.py`) is long term memory: the words a user said they know, kept per user and target language in the schema `memory`, read before a turn and added to after it (off until `MEMORY_ENABLED`), with routes to see, delete and switch it off. Layout: `main.py` only builds the app (middleware, routers, logic errors to 503); `routes/` holds one thin `APIRouter` per feature (validate, caller, quota, call the logic); `deps.py` the catalog and the models; the logic (`suggest.py`, `look.py`, `chat.py`, `conversations.py`, `lists.py`, `memory.py`) never imports FastAPI and raises its own errors (`errors.py`); `access.py` decides who may call and counts the quota; tests with pytest and a fake model (`test_chat_postgres.py`, `test_lists_postgres.py` and half of `test_memory.py` only with `CHAT_TEST_DATABASE_URL`, against the local Supabase); `learn/` holds Mannu's toy examples from the lessons; `run.py` starts it on port 8001 for the Dev app
- `web/` the web app (Angular): sign in, the chat (conversation and list side by side, with the conversations column in `chat/history/conversation-list.ts` and `chat/history/history-store.ts`), word cards and settings; `src/environments/` holds the Supabase address and publishable key per build; `src/app/api/schema.ts` is generated from the service's OpenAPI (`npm run api:types`); unit tests with Vitest, end to end with Playwright against fixtures. See `web/README.md`
- `docs/` longer documents (`architecture.html`) and screenshots attached to pull requests (`docs/screenshots/<feature>/`)
- Planned: `android/`
