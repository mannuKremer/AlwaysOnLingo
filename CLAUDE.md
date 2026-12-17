# AlwaysOnLingo: Product Bible

> Single source of truth for product and technical decisions. Read it before writing code or designing a screen. Challenge it when you have a better idea. Update it at the end of every feature, in the same commit.

---

## Vision

Your words, everywhere. AI decides which words matter to you; ambient exposure puts them in front of you all day.

- Which words: personal, made by AI from what the user tells it or gives it (an intent like a new job or a move, a story, an article, a file, a photo), matched against a verified catalog, and adapted over time to what the user already knows.
- Where: on the surfaces the user already looks at dozens of times a day, starting with the iPhone Lock Screen. No sessions, no streaks, no obligation.

Neither half is unique alone: many apps add AI, and a word list from a chatbot is forgotten the next day. A personal list seen fifty times a day is not. The AI is the heart of the product; ambient exposure is how it is delivered. The site and the phone are one product with one account (decided December 17): the same bot, the same lists, later the same practice. A feature is built on the site first, where the loop is fast, and comes to the phone when it is settled; the site keeps what only a site needs (the landing page). The Lock Screen stays calm: it shows words and asks for nothing.

## Where We Are Honestly

The project has two goals, and both are real:

1. A product experiment. Does seeing a word and its translation on the Lock Screen many times a day make words stick? Mannu is the first user and uses it daily.
2. An engineering standard. Build it the way a product company would (content backend, CDN, CI, automated publishing, tests, evals), and build the AI part with the industry's real tools, not toy exercises: structured output, evals, workflows, RAG, agents, LangGraph, observability, in Python, inside a real product with real clients.

The long term goal (personal tool, App Store product, something else) is still open. Do not build for imagined requirements. Build the smallest thing that answers the next question, but keep the data model ready to grow.

## Inspiration: GeorgianReader

This project grows out of GeorgianReader (`../GeorgianReader`), an app for learning to read Georgian through ambient exposure on Watch, iPhone, Lock Screen and Mac. What carries over:

- Exposure beats sessions. A glance is a learning event.
- Build for one real user first (Mannu), then generalize.
- Never demand attention, never create guilt.
- Simple exposure tracking before any smart scheduling.

What is different: GeorgianReader solves a bounded problem (33 letters). Vocabulary is unbounded, so content structure, a content backend and, later, personalization matter much more here.

---

## Core Concepts

### Concept, not word pairs

Content is stored as concepts. A concept is one meaning ("cat", "water") with a form in each language it has. There are no language pairs in the data.

```
concept: water   he: מים   en: water   ru: вода   it: acqua
concept: cat     he: חתול  en: cat     ru: кошка  it: gatto
```

One word with several meanings is several concepts (`address`: כתובת, `address_2`: לפנות). A concept does not need every language: a concept with only English and Hebrew simply never appears in a Russian track. Adding a language means adding one more form to each concept.

### Track

A track is what the user chooses to see: one target language (being learned) plus one helper language (already understood). The same concept data serves every track.

- Learn Russian with Hebrew: show `ru`, translate with `he`
- Improve English with Hebrew: show `en`, translate with `he`

The model must not assume a fixed pair anywhere, and no code may know about a specific language.

## Naming

One name per thing, used the same way in the UI, the code and this document.

| Name | What it is | In code |
|---|---|---|
| Concept | One meaning in the content, with a form in each of its languages | `Concept`, `Form` |
| Target language | The language being learned ("Learn" in the app) | `Track.target` |
| Helper language | The language already understood ("Translate to" in the app). Each row shows the other row's language greyed out | `Track.helper` |
| Track | Target plus helper language | `Track` |
| Word card | One concept shown in one track: word, translation, transliteration | `WordCard` (data), `WordCardView` (design) |
| Rotation | Which concept is shown when; a pure function of the clock and an interval. Same settings and same moment means same word | `WordRotation` (default `.standard`, 20 minutes; choices in `intervalChoices`), `ContentStore.rotationCards` |
| Word Widget | The WidgetKit widget, on the Lock Screen (small, one color) and the Home Screen (designed card) | `WordWidget` |
| Lock Screen Card | The full width designed card at the bottom of the Lock Screen and in the Dynamic Island. Technically a Live Activity | `LockScreenCardActivity`, `LockScreenCardAttributes`, `LockScreenCardController` |
| Settings | Track, level, only favorites and interval, picked in the app and shared with the widget through the App Group | `SharedSettings` |
| Account | The same Supabase account on the site and the phone. On the phone it is optional, in Settings: Google in the production app, a password for the local test user in Lingo Dev; the session is kept in the Keychain and refreshes itself | `Account` (app, `supabase-swift` Auth); build settings `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SIGN_IN_METHOD`; Info.plist `LingoSupabaseURL`, `LingoSupabaseKey`, `LingoSignInMethod` |
| Lock Screen list | The list the user put on the Lock Screen in My lists, on the phone: downloaded when the app opens, in background refresh and with Check my list, kept in the App Group. While there is one, the Word Widget, the Lock Screen Card and the Words tab rotate through its words in its own languages (the list wins over Learn and Translate to); without one, the catalog as before | `GET /lists/lock-screen` (service); `LockScreenList`, `LockScreenListCache`, `ContentStore.lockScreenCards` (LingoCore); `LockScreenListSync` (app) |
| Level | Word difficulty: Basic, Intermediate, Advanced, or All. Stored on each concept (1 to 3); the chosen level is remembered per target language | `LevelFilter`, `Concept.level` |
| Category | The topic of a concept (food, verbs, animals, work, money, technology, psychometric, ...). One per concept for now; every category needs an icon in `CategoryIcon` | `Concept.category`, `CategoryIcon` |
| Word detail | The full screen for one word: designed card, Listen button, its category in fixed pages of 10 with the open word highlighted, all languages on demand, a star | `WordDetailView`, `ContentStore.categoryPage`, `DeepLink` (`alwaysonlingo://word/<id>`) |
| Search | The search field of the word list. Looks in the word, the translation and the transliteration, in every level of the track, ignoring case and accents | `WordSearch` |
| Favorites | Words the user starred, per concept. With Only favorites on, the list, the Word Widget and the Lock Screen Card rotate through them in every level; with none in the track, the level is used | `Favorites` (app), `SharedSettings.favorites` |
| Content sync | The app checks the CDN manifest when it opens and in background refresh, downloads a newer version, verifies it and stores it in the App Group. The widget only reads it. The bundled file is the fallback, and the newer of the two wins | `ContentSync`, `ContentCache`, `ContentUpdater`, `ContentManifest` |
| App variants | Two apps side by side on one phone. Dev (Debug, run from Xcode): Lingo Dev, orange icon, its own bundle ids, App Group and link scheme. Production (Release, Archive, TestFlight, App Store): AlwaysOnLingo. Each has its own settings, favorites and widgets | build settings `APP_GROUP_ID`, `LINGO_URL_SCHEME`; Info.plist keys `LingoAppGroupID`, `LingoURLScheme`; `AppIconDev` |
| Create | The tab where the user writes an intent or pastes a text and gets words for it from the packs service: green seal for a word from the catalog, orange sparkles for a word the model generated. Shown only when a service address is set: the Dev app calls the service on the Mac, the production app the service on Cloud Run with an API key | `CreateView`, `PacksClient`; build setting `PACKS_BASE_URL`, Info.plist keys `LingoPacksURL` and `LingoPacksKey` |
| Conversation | The web chat: one list of words refined over turns with the bot, kept by the service and found again at `/conversations/:id`. Its languages are fixed by the first message; the level may change. Each reply says what it added and removed. Its title is written by the model in the first answer with something to name (in the interface language), or by the user with Rename | `chat.py` (LangGraph graph), `conversations.py`, `routes/chat.py`, table `chat.conversations` (service); `ChatSession`, `WordList` (web) |
| Conversations (the history) | The user's past conversations, newest first: a column on the start side of a wide screen (folds away) and a drawer on a phone, opened from the chat page's own bar. New chat, a search by title, rows grouped Today, Yesterday, Previous 7 days, Older, each with Rename and Delete | `GET`, `PATCH`, `DELETE /conversations` (`routes/chat.py`); `HistoryStore`, `ConversationList` (web) |
| Research | Before the chat answers, a small agent may search the web (Tavily, at most 3 searches a turn) for a work or topic the model does not know, and hands short notes to that turn's prompt only. Never saved; each search counts in the daily quota | `Researcher`, `research.py`; `WebSearch`, `TavilySearch`, `search.py` |
| Badger | The honey badger, the product's character: the logo, the favicon and the face beside every reply, in four moods (neutral, happy, curious, sleepy). A tap makes it hop and smile, with a heart | `Badger`, `BadgerMood` (web); `web/public/favicon.svg` |
| Look | How the web app looks for this user, designed by the model from a description: two palettes (light and dark) that redefine the color tokens, a background pattern, one emoji and the corners. Never the logo, the font or the layout. Not the light or dark theme, which is still `theme.ts` | `Look`, `POST /look`, `look.py` (service); `look.ts`, `LookStore`, `LookSession`, `LookDesigner`, `LookBackdrop` (web) |
| Sections | The web app's places, as tabs in the top bar: Home (`/home`, where a signed in user lands; on a phone the logo is Home and the tab steps aside), Create (the chat, `/chat` and `/conversations/:id`; it comes back to the open conversation) and My lists (`/lists`); later Practice. The top bar holds only what belongs to the whole site (logo, sections, Site settings, account); each section keeps its own controls in its page | `Section`, `sectionOf` (`app.ts`) |
| Home | The page a signed in user lands on (the logo leads there): what is on the Lock Screen now, the latest conversations, the week, Practice to come. A mockup: the Lock Screen and the week are samples, the conversations are real. The landing page stays for visitors who are not signed in | `HomePage` (`home/`) |
| List | A conversation's list of words saved as its own thing with Save: a copy, one per conversation, Save again replaces its words, and it outlives the conversation. One list per user is on the Lock Screen. Called a pack in older notes | `SavedList`, `ListStore`, `lists.py`, `routes/lists.py`, schema `lists` (service); `ChatSession.save`, `SaveState` (web) |
| My lists | The page of the lists the user saved, with the one meant for the Lock Screen marked; each can go on the Lock Screen, open its conversation or be deleted | `ListsPage` (`lists/`) |
| Site settings | The web app's panel for how the site looks and speaks: the look, the theme and the interface language, behind the gear in the top bar. Not the learning settings (Learn, Translate to, Level), which sit above the chat input | `SiteSettings`, `ThemeToggle`, `LocalePicker` (web) |
| Content pipeline | The Node and TypeScript tools that write content to Supabase and publish it to the CDN | `content-pipeline/` |

Rules:
- All settings live in the app and are stored in the App Group (`group.com.mannukremer.AlwaysOnLingo`, and `.dev` for the Dev app). The Word Widget and the Lock Screen Card only read them.
- Every surface asks `ContentStore` for the card at a moment. With the same settings, the same moment always means the same word.
- Without a push server the Lock Screen Card can only change when the app runs (foreground or background refresh), so it may lag behind the widget. A platform limit, not a bug. Push from the server fixes it (see Roadmap).

---

## Data Model and Content Flow

- Language: a language code (`he`, `en`, `ru`, `it`), native and English name, text direction, speech locale.
- Concept: stable id (never changed once shipped), rank, level, category, owner (null for the shared catalog), and forms.
- Form: text, transliterations keyed by helper language, status (`draft`, `review`, `approved`), source (`seed`, `claude`, `psychomannu`, ...).
- Track: target plus helper language code.
- Reserved for later: exposure records keyed by concept AND target language, gender or article, example sentence.

How content flows:

1. Supabase (Postgres, RLS on) is the source of truth.
2. The content pipeline writes to it: `add` for TSV batches in `content-pipeline/data/`, `import-pairs` for bilingual CSV lists in `content-pipeline/data/imports/`. `add` never overwrites: for an id that already exists it adds only the missing languages, and then the concept takes the file's level and category; a concept that already has every language in the file is left untouched.
3. `publish` builds a file from approved forms only and uploads an immutable `concepts/v<N>.json` (cached a year) and a small `manifest.json` (cached 60 seconds) to a public Storage bucket behind the CDN. It skips when nothing changed.
4. The app downloads newer versions itself. `npm run release` also refreshes the copy bundled in LingoCore, the offline fallback.

Current content: about 5000 concepts. About 1600 everyday words in all four languages (about 300 basic, 900 intermediate, 400 advanced; the batch of October 14 was written by Claude and not yet reviewed by native speakers) and about 3400 psychometric words in English and Hebrew only (category `psychometric`, level 3). Words that were on both lists live once: the psychometric concept was completed with Italian and Russian and took the everyday level and category.

---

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

## What Exists Today

iPhone app:
- Words tab: the list of the current rotation, with search and swipe to star.
- Word detail: card, Listen (built in iOS voices, offline), category pages, all languages, star.
- Create tab: text in, words out, through `POST /suggest` (Dev app: the Mac; production: Cloud Run). Nothing is saved yet.
- Account in Settings (optional): Continue with Google in the production app, an email and password form in Lingo Dev (the local test user from `supabase/seed.sql`, against the local Supabase on the Mac). Signed in, Settings says which list is on the Lock Screen, with Check my list and Sign out (this phone only).
- The Lock Screen list: the list chosen in My lists on the site, rotated by the widget, the card and the Words tab instead of the catalog (see Lock Screen list in the naming table). A word the model generated has no card of its own yet: opening it says Word not found.
- Settings tab: Learn, Translate to, Level, Only favorites, Change every; Lock Screen Card switch; Content (version, words in this track, words in all languages, check for new words); background update log.

Web app (`web/`, run locally with `npm start`):
- A landing page at `/` for visitors who are not signed in (`LandingPage`): what the product is, how it works in three steps, checked words first, the look, and the badger who doesn't care if you skip a day; translated like the rest of the interface. It names no feature that does not exist yet (no practice).
- Sign in (Supabase Auth: Google in production, a password form for the local test user in development) and a not invited page; the service decides, the browser follows its answers (see Going online, pull request 3).
- Sections in the top bar (`Section` in `app.ts`): Home, Create and My lists. The logo leads Home; on a phone the Home tab is hidden and the logo is Home. A signed in user lands on Home (after sign in, and from `/`, which stays the landing page for visitors). The top bar holds the logo, the sections, Site settings and the account; the chat's own controls (the conversations button and New chat) sit in a bar at the top of the chat page, with the conversation's title (New chat as an icon only on a phone). Create links back to the open conversation, so a visit to My lists loses nothing.
- Home (`/home`, `HomePage`): a mockup. A drawn Lock Screen with the date, the time and a sample word, from which list and how often it changes (Change the list leads to My lists); the user's four latest conversations (real, from `HistoryStore`) and New conversation; a sample line on this week; Practice marked Coming soon. A note says what is a sample.
- Save list, at the top of the list in the chat: copies the conversation's list to My lists (`POST /lists` with the conversation id; the service reads the words from the conversation, never from the browser). Afterwards it says Saved in My lists; a reply that changes the words turns it into Save changes, with a line saying the list changed since it was saved.
- My lists (`/lists`, `ListsPage`): the saved lists, the last saved first, as cards (title, track, word count, date, the first six words with their translations, "and N more"), the one on the Lock Screen marked. Show on the Lock Screen (one at a time), Open the conversation (when it still exists) and Delete (asks once more). An empty page says how to make a list, and a note says the iPhone does not show the lists yet. New list opens a new chat.
- Create, one chat screen with memory: describe a situation, get the words, then refine the list together ("I know кофе", "more spoken"). When the request names a song, a book or a topic the model does not know, the service first searches the web for it (Research) and takes words from what it found. The conversation and its list of words sit side by side, equally wide until the user drags the handle between them, each scrolling on its own, under the conversation's title; on a phone they are two tabs, Conversation and List (N), and the List tab counts what the latest reply added (+N). The list (`WordList`) has one compact row per word (the word, its translation, a mint dot for the catalog or an ember dot for a generated word, level bars, a reason written by the model in the interface language, and a Listen button that reads the word aloud with the browser's own voices, `Speech` in `core/speech.ts`, by the catalog's `speechLocale`; like the iPhone, no button when the browser has no voice for the language, rather than a wrong accent), with the words the latest reply added marked New and the ones it removed shown struck through at the end. Every reply is one short sentence plus up to six changes as chips ("and N more"). A vague message (a greeting) gets a question back and changes nothing. The first message (`POST /conversations`) moves the page to `/conversations/:id`, which survives a reload (`GET /conversations/:id`); later messages go to `POST /conversations/:id/messages`. Changing Learn or Translate to starts a new conversation; New chat too.
- Resizing on a wide screen: a handle between the conversations column and the chat, and one between the conversation and the list (`ResizeHandle`, one directive for both, in `resize-handle/`). Drag it, or focus it and use the arrows, Home and End; a double click gives back the original width. Its limits are the panes' own CSS `min-width` (and 28rem at most for the column), it flips in Hebrew, and the widths are kept in the browser. No handles on a phone.
- Conversations (the history): a column on the start side (left, right in Hebrew) that folds away with the button at the start of the chat page's own bar (kept in the browser); on a phone the same button opens it as a drawer. New chat, a search (by title, ignoring case and accents), then the conversations grouped Today, Yesterday, Previous 7 days and Older (by the local day of the last turn), each row with its title (or "Conversation from <date>" until it has one) and its track (`ru → he`), the open one highlighted. A menu on each row renames it in place or deletes it after a confirm; deleting the open conversation starts a new chat. Opening a conversation in other languages switches Learn and Translate to to its own. The list is asked again after every turn, so a new conversation appears at the top with its title. Settings line above the input (Learn, Translate to, Level, kept in the browser), three example situations picked at random on every visit from a pool of 24 in `chat/examples.ts` (written once, translated with the interface; none names a place or a language, so every one fits every track), a stop button (it stops the browser, not the service, which may still save the turn), clear errors when the service is down or busy, and when the daily quota is used up (with the time it renews). The interface is in English, Hebrew (right to left), Russian and Italian, picked in Site settings, apart from the learning settings, next to the theme (as the system, light or dark, kept in the browser; dark mode redefines the same color tokens); language names come from the browser (`Intl.DisplayNames`). Translations live in `web/public/i18n`, and CI checks that they match the messages in the code.
- Site settings (the gear in the top bar): a panel on the end side of the page (the whole screen on a phone) with the look, the theme and the interface language. It does not cover the page and stays open while the page is used, so a new look shows on the real screen; only its close button or Escape hide it. Visitors who are not signed in get the theme and the language only.
- Design (Your look, in Site settings): a small chat that designs the site's look from a description ("falafel frying in deep oil" becomes golden brown with bubbles and 🧆), through `POST /look`. Every answer is applied at once, so the site is the preview; Undo walks back, Original look returns to the site's own, and the look is kept in this browser. Hiding the panel neither stops a request nor forgets the conversation; both last until the page is reloaded. Requests count in the same daily quota.

Surfaces:
- Word Widget: Lock Screen (rectangular, inline, circular) and Home Screen (small, medium). Rotates on a timeline built ahead, up to 12 hours.
- Lock Screen Card with Dynamic Island, refreshed by the app in the foreground, every slot while open, and in background refresh.

Backend and automation:
- Supabase schema and migrations in `supabase/`, with database tests (pgTAP) run against a local Postgres. Every migration, the access tables (`invites`, `usage`, `consume_quota`, `refund_quota`) included, is applied to the cloud project; new ones go through the `Migrations` workflow.
- The packs service on Google Cloud Run: `https://packs-290055998223.europe-west1.run.app`, and behind the site at `https://alwaysonlingo.web.app/api`. It accepts a Supabase token from the site (invite list and quota) or `X-API-Key` from the iPhone. It calls models through OpenRouter (`@preset/lingo`). Its secrets (`openrouter-api-key`, `gemini-api-key` for the fallback, `packs-api-key`, `supabase-secret-key`, `chat-database-url`, `tavily-api-key`, `langsmith-api-key`) live in Secret Manager; a budget alert at 20 ILS a month watches the billing account.
- GitHub Actions: `LingoCore tests` (swift test on macOS, only when LingoCore changes), `Packs service` (ruff and pytest, only when `services/packs` changes; on main, then a deploy to Cloud Run), `Content check` (type check and offline validation of every batch file, on every push and pull request), `Publish content` (on new batch files in main, or by hand with Run workflow), `Release` (by hand: creates the next release tag, which Xcode Cloud builds and sends to TestFlight), `Web` (lint, Prettier, Vitest, build, Playwright, and a check that the API types match the service; when `web/` or the service code changes; on main, then the tested build goes to Firebase Hosting), `Migrations` (by hand only: lists the pending migrations of the production database, and applies them when Run workflow is started with Apply), `Database` (applies every migration to a fresh local Postgres, runs the pgTAP tests and a concurrency check of the quota; when `supabase/` changes), `Supabase keepalive` (Monday and Thursday, one small database query, because the free plan pauses a project after 7 days without activity and the CDN keeps most traffic away from it).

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
- `services/packs/` the packs service (Python, FastAPI, uv): `POST /suggest` turns text into words, matched against the catalog; `POST /look` (`look.py`) designs the web app's look and corrects it for contrast; `/conversations` (`chat.py`, `conversations.py`, `routes/chat.py`) is the web chat with memory and its history (list, rename, delete), with web research before each answer (`research.py`, `search.py`); `/lists` (`lists.py`, `list_store.py`, `routes/lists.py`) saves a conversation's list and lists, renames, moves to the Lock Screen and deletes the saved lists. Layout: `main.py` only builds the app (middleware, routers, logic errors to 503); `routes/` holds one thin `APIRouter` per feature (validate, caller, quota, call the logic); `deps.py` the catalog and the models; the logic (`suggest.py`, `look.py`, `chat.py`, `conversations.py`, `lists.py`) never imports FastAPI and raises its own errors (`errors.py`); `access.py` decides who may call and counts the quota; tests with pytest and a fake model (`test_chat_postgres.py` and `test_lists_postgres.py` only with `CHAT_TEST_DATABASE_URL`, against the local Supabase); `learn/` holds Mannu's toy examples from the lessons; `run.py` starts it on port 8001 for the Dev app
- `web/` the web app (Angular): sign in, the chat (conversation and list side by side, with the conversations column in `chat/conversation-list.ts` and `chat/history-store.ts`), word cards and settings; `src/environments/` holds the Supabase address and publishable key per build; `src/app/api/schema.ts` is generated from the service's OpenAPI (`npm run api:types`); unit tests with Vitest, end to end with Playwright against fixtures. See `web/README.md`
- `docs/` longer documents (`architecture.html`) and screenshots attached to pull requests (`docs/screenshots/<feature>/`)
- Planned: `android/`

---

## How We Work

- Mannu decides; Claude proposes, builds and explains. Alternatives are explained in words, without code.
- This product is first of all how Mannu learns AI engineering, so learning comes before speed. The first time a technique appears (LangGraph, a checkpointer, embeddings, an agent, streaming, ...), Claude teaches it before building: what problem it solves, the concepts, a tiny example, and only then the product code, in small chunks with a stop after each one for questions. The second time the same technique appears, Claude may just build it and open a pull request, explaining only what is new.
- Claude commits as `mannukremer <mannukremer@gmail.com>` only when Mannu says yes to that specific commit, with a message of one or two sentences and an area prefix (`Web: ...`). Never on its own initiative: approving a plan or asking for a change is not a yes to commit it. Mannu pushes.
- Changes made from the cloud (without the Mac) go on a branch named `claude/<name>` and reach main through a pull request that Mannu merges.
- New words: a TSV file in a pull request. CI validates it; merging publishes it. Quick fixes can be made directly in Supabase, then Run workflow on Publish content.
- At the end of every feature: tests, a commit, and an update to this file in the same commit.
- One conversation per feature or topic. Long conversations get summarized and lose detail; this file and the git history are the memory.
- Secrets never enter the repo or the chat. The Supabase secret key lives only in `content-pipeline/.env` (ignored) and in GitHub Secrets as `SUPABASE_SECRET_KEY`. The same will hold for the Claude API key and the App Store Connect key.
- The repo is private today but may become public. Nothing here should be a secret, and private business ideas belong in a private document, not in the repo.
- Code comments in English only.

## Releasing a Version

Two apps live side by side on the phone: Lingo Dev (orange, run from Xcode on the Mac) for trying things, and AlwaysOnLingo (violet, from TestFlight) for daily use. They are allowed to differ: the violet app changes only on a release, the orange one only when Run from Xcode.

Changing and releasing are separate. Merging to main changes nothing on the phone; a release does, and it needs no Mac:

1. A change reaches main through a pull request (from the phone, or a push from the Mac).
2. When ready, Mannu taps Run workflow on the `Release` workflow in GitHub Actions (works in the GitHub app), with an optional title. It creates the next tag `release_<N>` on main and a GitHub release. A tag can also be made by hand in Releases, Draft a new release; any tag beginning with `release` works.
3. Xcode Cloud (workflow Release, start condition: tags beginning with `release`) archives the app, sets the build number by itself and sends the build to the internal TestFlight group. It emails when done, in about 5 to 10 minutes.
4. Update in the TestFlight app and check Settings > App version in the violet app.

Rules:
- Everything merged to main is meant to be released. Half done work stays on a branch.
- Build numbers come from Xcode Cloud (App Store Connect > Xcode Cloud > Settings > Build Number); `CURRENT_PROJECT_VERSION` in the project matters only for a manual Archive. Raise the version (`MARKETING_VERSION`, for example 1.0 to 1.1) only for a meaningful change.
- The tag number and the build number are independent (`release_4` built 1.0 (3)).
- Claude cannot create tags from the cloud (only `claude/` branches can be pushed), so a release always needs Mannu's tap.
- Manual fallback from the Mac: Any iOS Device, Product > Archive, Distribute App > App Store Connect, after raising the build number above the latest one.
- App Store Connect: app AlwaysOnLingo, bundle id `com.mannukremer.AlwaysOnLingo`, team Emanuel Kremer (`AJ5U5AXC75`), internal testing group Mannu with automatic distribution. Xcode Cloud reads only the AlwaysOnLingo repository. A TestFlight build expires after 90 days; a new build restarts the count.
- The App Store page stays a draft (Prepare for Submission) until a deliberate decision to publish.
- Xcode Cloud settings live in App Store Connect (Xcode Cloud > AlwaysOnLingo > Workflows), not in the repo. Two workflows:
  - `Release`: start on tags beginning with `release`; Archive iOS, scheme AlwaysOnLingo, App Store Connect distribution; post actions TestFlight Internal Testing (group Mannu) and Notify. Environment: the secret variable `PACKS_API_KEY` (the value of `packs-api-key` in Secret Manager), which `ci_scripts/ci_pre_xcodebuild.sh` writes into the app.
  - `Check`: start on every pull request (any source, any target, any file), auto cancel on new pushes; Build iOS, scheme AlwaysOnLingo; no TestFlight. Its result shows as a check in the pull request. Merge only when it is green.
- Xcode Cloud has 25 free compute hours a month (see Usage). A check build takes about 5 minutes.

## Design Principles

1. Always on, never demanding. The product is present all day and asks for nothing.
2. One glance, one word. Anything on the Lock Screen must be understood in under two seconds.
3. Correctness over quantity. A wrong translation shown 50 times a day is worse than no word. Unverified content is marked as such.
4. Generic in the model, specific in the product. The code knows about many languages; the user sees one track.
5. Decide late. When a question is not answered by real usage yet, leave it open and write it down here.

---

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

---

## Roadmap

Candidates in rough order, not commitments. Each one gets its own conversation and, when it grows, its own file in `docs/`.

### 1. Distribution: TestFlight without the Mac

Done: paid team, app in App Store Connect, internal group, and Xcode Cloud (chosen over GitHub Actions for the app build, since it signs by itself and has free build hours in the membership) building every release tag and sending it to TestFlight, started by the Release button in GitHub Actions (see Releasing a Version). A feature requested from the phone reaches the phone without the Mac. Every pull request is built by the Xcode Cloud Check workflow before merging. Later: a public TestFlight link.

### 2. Personal word packs (the next big thing)

Every person gets the words that matter to them.

Inputs, all reduced to text plus intent:
- Intent: "I am moving to a fintech company in Berlin".
- Material: an article, a file, a word list, a photo of a sign, menu or book page.

Pipeline: understand the input and propose candidates (words for the intent, or words extracted from the material, reduced to base form, filtered by the user's level), resolve each candidate to a concept by word and meaning, complete what is missing (translations, transliteration, level, category), save as a pack, and let the user remove known words and flag wrong translations.

Retrieve first, generate the gap: candidates found in the catalog are reused; missing ones are generated and saved to the shared catalog with a `generated` status, shown to the user at once, and promoted to `approved` after review when many users keep them. The catalog grows exactly where people need it. Concepts are shared; packs are private, and source documents are never stored.

Needs: the packs service (`services/packs`) calling the Claude API, tables `packs` and `pack_items`, accounts (Supabase Auth with Sign in with Apple), later embeddings and pgvector for matching by meaning.

First version, for Mannu only and without accounts: one text field in the app (intent or pasted text), one pack of a few dozen words rotating on the Lock Screen, exact matching, generation for the rest.

Step 1, done: `services/packs` with `POST /suggest` (model suggestions as structured output, exact catalog matching by target form and English base form, verified or generated per word, nothing stored). Step 2, done: it runs with a real Gemini key (`gemini-flash-lite-latest`; the full Flash model often answered 503 on the free tier), a model or catalog failure is a clear 503, and the Create tab in the Dev app calls it on the Mac.

Running it for the Dev app: start `services/packs/run.py` (PyCharm or `uv run python run.py`), which listens on the whole local network on port 8001. The Dev build points to `http://<Mac local host name>.local:8001` (build setting `PACKS_BASE_URL`, Debug only; `NSAllowsLocalNetworking` lets plain http reach it). It sends `X-API-Key: local-dev` (build setting `PACKS_API_KEY`, Debug only; Release gets the real key from Xcode Cloud), so the service's `.env` needs `PACKS_API_KEY=local-dev`: with `SUPABASE_URL` set, as for the web app, an empty key opens nothing and the Dev app gets 401. The iPhone and the Mac must be on the same Wi‑Fi, without a VPN. If the Mac answers on `localhost` but the iPhone times out, the macOS firewall is blocking Python: allow it in System Settings, Network, Firewall, Options.

Step 3, done: the service runs in a container (`Dockerfile`, dependencies installed from `uv.lock` in their own layer, a non root user, `PORT` from the platform) and is deployed to Cloud Run with its secrets from Secret Manager. Deploying by hand, from `services/packs` with gcloud logged in to the project: `gcloud run deploy packs --source .` with the flags in `services/packs/README.md`. Cloud Build builds the image on Intel, so the Mac's ARM image is only for local tries. The build service account needed the role `roles/run.builder`, and the runtime account `roles/secretmanager.secretAccessor`.

Step 4: the production app talks to the Cloud Run service: its address is `PACKS_BASE_URL` for Release, and the API key comes from the Xcode Cloud secret `PACKS_API_KEY` at build time, never from the repo. A key inside an app can be extracted by a determined person, so it only stops casual use; the real protection is accounts with a per user quota.

Step 5: LangSmith tracing (`tracing.py`). With `LANGSMITH_API_KEY` set (a Tracing Only key, write only), every `/suggest` becomes a trace in the project `alwaysonlingo`: the request, the Gemini call through `wrap_gemini` (prompt, JSON answer, tokens, latency) and `match_catalog`. Without the key nothing is sent; tests force `LANGSMITH_TRACING=false`. The cloud service traces too (November 23): `langsmith-api-key` in Secret Manager, in the LangSmith project `alwaysonlingo-prod`, apart from local tries in `alwaysonlingo`; the privacy page says that what users write is kept there.

Step 6: the first eval (`evals/suggest_eval.py`, run by hand on the Mac). Eight fixed requests across tracks and levels in the LangSmith dataset `packs-suggest-v1`, the real pipeline as the target, and two code evaluators in `src/packs/evaluators.py`: `level_match` (share of words at or below the requested level) and `catalog_rate` (share from the catalog). It uses its own key, `LANGSMITH_EVAL_API_KEY` (Personal Access Token). The same key lets `evals/fetch_trace.py <trace or thread id>` download a trace (or every turn of a chat thread) from the local and `-prod` projects to `services/packs/traces/` (ignored by git), to read or analyze it outside LangSmith. Why: the first trace showed basic level requests returning level 2 words, both because the model rates honestly against a prompt that asks for relevance and a level at once, and because catalog words keep the catalog's level. Measure first, then fix, then measure again. Next evaluator: relevance, with a model as judge.

Baseline (October 31, experiment `baseline-bbbf7305`, `gemini-flash-lite-latest`, 10 words per request): `level_match` 0.65, `catalog_rate` 0.70, median latency about 1.8 seconds. What it showed:
- The level problem is in level 1 requests: doctor in Moscow 0.30, cafe in Rome 0.40, restaurant in Milan 0.50. Level 2 requests scored 0.50 to 1.00.
- `level_match` is blind at level 3: it counts words at or below the requested level, and no word is above 3, so a level 3 request always scores 1.00. The average is flattered by the two level 3 requests. Fix the evaluator too (for example score only requests below level 3, or penalize words far below the level).
- `catalog_rate` was lowest for the Haifa apartment (en with ru, 0.30) and the job interview (it with en, 0.40). Suspected cause for Haifa: the matching bug below (a concept without one of the track languages); not yet checked in the traces.
- Matching fix (November 16): the catalog index keeps every concept for a form, in rank order, and `Catalog.find(..., having=(target, helper))` returns the first one with both languages of the track. Before, the first concept with that form won even without the target or helper form (for example a psychometric word in English and Hebrew only), and the word was shown as generated. Not yet measured against the baseline.
- Not yet checked: whether the words above the level come from the model or from the catalog. Open the doctor in Moscow row and look at each word's level and source; that decides the fix.
Paused here to build the web app; resume from this point.

Moved to OpenRouter (November 16). The first preset (`@preset/course-default`, free models first) took about 11 seconds for words and 27 for a look: Nemotron, a free reasoning model, spent about 90% of its tokens thinking and sometimes returned broken colors. A preset of its own, `@preset/lingo` (November 17): Gemini 3.5 Flash Lite, Gemini 3.1 Flash Lite, Claude Haiku 5.5 as fallbacks, no reasoning settings (Gemini 3.5 Flash Lite refuses `reasoning.enabled: false`, and does not think by default anyway). About 2.5 seconds for words and 2 for a look. OpenRouter caches a preset for a few minutes after an edit. The cloud service moved too (November 21): `openrouter-api-key` in Secret Manager, passed by the `Packs service` workflow with `LLM_MODEL=@preset/lingo`; the Gemini key stays as the fallback.

Next: the eval run again to measure the matching fix against the baseline, tracing in the cloud service, a fix for the level (and for `level_match` at level 3) measured against the baseline, and Google sign in on the production iPhone app (step 8 of the web app, below).

### 3. Agentic AI, practiced on this product

Each topic has a real job here. Suggested order:

1. Structured output: one word in, a full concept out (all languages, transliteration, level, category, a flag for several meanings), validated against a schema.
2. Evals: a gold set of verified words from the catalog; every prompt or model change is measured for accuracy, latency and cost, also in CI.
3. Workflows: the pack builder as a fixed chain. Prompt chaining, routing (intent, text or image), parallel completion, evaluator and optimizer for translations.
4. RAG with pgvector: embeddings for every concept; retrieve related concepts for an intent and let the model choose and complete. Optionally ground translations in a dictionary such as Wiktionary.
5. An agent with tools (search the catalog by meaning, get or create a concept, check a dictionary, add to a pack), and learning when an agent is worth it and when a workflow is better.
6. LangChain and LangGraph (Python): rewrite the pack builder after it works with the plain Claude SDK, including human approval steps.
7. Multimodal: photos to words.
8. MCP: an AlwaysOnLingo MCP server (search, add to pack, show pack), so words can be added by asking Claude from anywhere.
9. Observability and cost: tracing, prompt caching, the Batch API (for example translating the psychometric list to Russian and Italian at half price).
10. Human in the loop: the review queue for drafts, built on the existing `status` field.

### 4. Lock Screen Card push

With a paid account the server can push updates to the Live Activity (for example from a Supabase function on a schedule), so the card rotates exactly like the widget.

### 5. Web app: the AI workbench, later also practice

The web app (`web/`, Angular) comes before the rest of the roadmap, because it is where the agentic work is practiced: workflows, LangGraph, several agents, and later a live view of how an agent thinks. A browser gives a much faster loop than the iPhone (no Xcode, no TestFlight, no shared Wi‑Fi) and room to show an agent's steps. It started as one chat screen, and other screens come only when the bot needs them. Since December 17 the site and the phone are one product (see Vision): what is built here first (the chat, My lists, later practice) comes to the phone afterwards.

The product idea: Create becomes a conversation. The user describes a need, the bot proposes words, and they refine the list together (I already know caffè, give me something more spoken) before it is saved as a pack that rotates on the Lock Screen.

Decisions (October 31):
- Angular, latest version: standalone components, `@if` and `@for`, signals for screen state, RxJS for the stream of events from the agent. Style: single quotes, pipes, logic kept in one method. Every component keeps its markup in its own `.html` file next to the `.ts` (`templateUrl`), never an inline `template`.
- Tailwind with Angular CDK (overlay, menu); components written by hand. Its own identity, redesigned on November 22 (direction C of the Lingo Honey Badger canvas in Claude Design, a blend of a calm Speak-like base and Duolingo's playfulness): nearly white paper, one color, honey, used sparingly (the New mark, the border of new words, the translation as dark honey text), ink for primary buttons, cards with a thin line and a flat 2 px lift (`lift`, `lift-honey` in `styles.css`), medium corners, the user's message as a neutral bubble with one small corner, and one typeface (Rubik, self hosted, because it draws Latin, Cyrillic and Hebrew alike). The honey badger (`Badger`, four moods: neutral, happy, curious, sleepy) is the logo and sits beside every reply; it stands for the product's promise: no streaks, the badger doesn't care if you skip a day. The playful side belongs where it fits (practice, the landing page), not in the working screens. Token names stayed the same (a look redefines them): `accent` is dark honey text, `magenta` is now the bright honey for fills. Light and dark redefine the same color tokens. Its mood follows the reply (`replyMood`): happy when words were added, curious when the bot asks back (a reply that changed nothing) or the service could not read the request, napping when the service is down, busy or out of today's quota, otherwise listening; a conversation that is not found gets a curious badger, one that could not be opened a napping one. Next: practice as its own feature, as a third section beside Create and My lists.
- Talking to the agent: plain request and response for now. Streaming decided late (November 18): the answers are structured (word cards, a look), not free text, so word by word streaming does not apply, and with `@preset/lingo` a request takes about 2 seconds, so there is nothing to show while waiting. Streaming comes when an agent takes real steps (search the catalog, generate the gap, check translations) long enough to be worth showing: then Server Sent Events wrapped in an Observable, carrying steps and cards one by one (or a partial object for a look). First check that Firebase Hosting and Cloud Run do not buffer the response. TypeScript types are generated from the service's OpenAPI, never written by hand.
- First version features: the agent's steps in a collapsible line (once there are steps worth showing), a stop button, Markdown, and words shown as cards (the agent returns data, the interface decides how to show it). With conversation memory: a list of conversations. Later: regenerate and edit, files and images, a live graph of the agent.
- Languages: the interface is in English, prepared for translation with `@angular/localize` (one build, translations loaded at runtime from JSON in assets before the app starts; changing the language reloads the page, which also flips the direction). The conversation works in any language: every message has `dir="auto"`, and inside word cards the direction comes from the catalog's language data, never from a guess.
- Settings like the iPhone: Learn, Translate to, Level, picked by the user, kept in the browser and sent with every message. The bot does not change them.
- Layout (changed on November 24: sections as tabs, see step 6): one top bar for the whole site (logo, New chat, interface language, theme) and the chat under it, with the input fixed at the bottom; no side column until saved conversations need one (then as a drawer). The learning settings are a chip above the input that opens the choices as buttons. Routes: `/` is the landing page for visitors who are not signed in (`landingGuard` sends a signed in visitor on to `/chat`, `/home` since November 24, so Google's redirect back to `/` still works without a new redirect URL), `/chat` for a new chat (moved from `/` on November 23) and `/conversations/:id` for a conversation (first `/c/:id` like other chat apps, renamed on November 22: names are spelled out, and the page and the API now share one name). Signed out, the top bar shows Sign in instead of the account menu.
- Development: `ng serve` on port 4200 with a proxy from `/api` to the packs service on port 8001, so there is no CORS and the code always calls `/api`. No secret ever lives in the browser; before the site is public it needs sign in and a per user quota.
- Tooling: npm, Vitest for unit tests, one Playwright test against a fake API, ESLint (angular eslint) and Prettier with single quotes, and a `Web` workflow in GitHub Actions that runs only when `web/` changes.
- Step 1, done: the browser alone, talking to `POST /suggest` as a plain request and response (see What Exists Today). The languages and the default track come from the published catalog on the CDN.
- Step 2, done: the site is online, safely (decisions and pull requests below).
- Step 3, done (November 22): the chat keeps the conversation. It is step 1 of the agentic path Mannu chose in November (1 memory with LangGraph, 2 meaning search with embeddings and pgvector, 3 an agent with tools, 4 live steps with streaming, 5 simulated users with a model as judge for evals). Decisions:
  - Memory lives in the service, not the browser: LangGraph with its Postgres checkpointer, one thread per conversation (`thread_id` is the conversation id and the web address `/conversations/:id`). The browser sends only the new message; the checkpointer loads the rest. A model has no memory of its own: every turn the node builds the prompt from the state (the current list, the words the user knows, the last 20 messages, the new one), so everything is saved and only the prompt is cut.
  - The graph is minimal on purpose: one node, `respond`, and no tools yet. State: `messages` (LangChain messages with the `add_messages` reducer), `pending` (the new message, which joins `messages` only when the turn succeeds, so a failed turn leaves no trace and a retry is not doubled), `words` (replaced each turn) and `known`. What a run needs but must not be saved (the track, level, locale, the catalog and the model) is LangGraph's run context (`ChatContext`, `Runtime`).
  - The model answers only with what changes (`ModelChatAnswer`: message, remove, add, known), never the whole list, so words the user did not ask about cannot change by accident; the code applies it, matches new words in the catalog (`match_catalog`, so the seals stay right), keeps known words out whatever the model says, and caps the list at 30. Each reply's added and removed words are saved with it, so a reload shows them.
  - Storage: the schema `chat` (migration `20261121120000_chat`), which the Data API does not expose, so no table there (ours or LangGraph's) can be read with the publishable key. `chat.conversations` records the owner (`user:<uuid>`), target and helper; the service checks it before every turn and answers 404 for someone else's conversation (a 403 would say it exists). LangGraph's own tables are created by its `setup()` when the service starts. The service connects directly as the role `packs_chat` (may use `chat` and nothing else; its `search_path` is `chat`), through a pool of at most 3 connections opened in `lifespan`; its password is set by hand per database (locally by `seed.sql`) and its connection string is `CHAT_DATABASE_URL` (Secret Manager `chat-database-url`). Without it the chat keeps conversations in memory.
  - Only signed in users may chat (403 for the iPhone key, which is every phone at once). Each message counts one request in the quota, refunded when the model fails; reading a conversation is free. A first message that fails deletes its conversation and checkpoints.
  - Tested with pytest (the graph with a scripted fake model and `InMemorySaver`, the routes, and against the local Postgres: a conversation survives a restart), pgTAP (the schema is closed to `anon` and `authenticated`, `packs_chat` cannot read `invites` or `usage`), Vitest and Playwright; by hand on the Mac with the real model: three turns, "I know" removed the words, a reload showed the same conversation, "hello" got a question.
  - Seen in the first real conversation: catalog matching by form can pick the wrong meaning (`карта` for card payment matched the concept map). Matching by meaning is step 2 of the path (embeddings). "More spoken" added words without replacing any; how well the bot refines is for the evals of step 5.
  - Step 4, done (November 22): step 3 of the path came before step 2. The chat searches the web (Tavily), so "words from a song by <artist>" finds the text and takes words from it instead of refusing or inventing. Learned first with two toys in `services/packs/learn/` (02: the agent loop with a fake tool; 03: Tavily with a search budget). Decisions:
    - Before the answer, `respond` runs a research loop (`research.py`: a model with one tool, `web_search`, in a LangGraph graph of model, `ToolNode` and `tools_condition`). The model decides whether to search; a situation, a greeting or "I know X" searches nothing. After the loop, a second call reads the pages and answers as structured output (`ResearchNotes`: one sentence on the work, the page, and up to 40 single words or expressions of at most three words, checked again in code), so the notes cannot carry a copied line; nothing found means None, and no second call when nothing was searched.
    - The loop is compiled with `checkpointer=False`: a graph called inside a node otherwise inherits the chat's checkpointer, and a test showed the pages would then be saved with the conversation. Notes go only into that turn's prompt, never into the state.
    - The budget: at most 3 searches a turn, told to the model, enforced by the tool (a refusal it can read, so it always ends with notes), with `recursion_limit` 12 as the hard stop. Each search counts one request in the daily quota and is not refunded; a used up quota stops the searching, never the turn. Any failure of the search or the loop means no notes, and the chat answers as before. A failed search ends the searching for that turn (November 23: the Tavily key in Secret Manager had been saved with quotes, Tavily answered 401, and the model tried three queries for about 8 seconds before answering from memory; the secret was fixed the same day).
    - The chat's prompt treats a song, an artist, a book or a film as a topic, and may say a word appears in a work only when the notes found it there; nothing found is ever copied. Web text is data inside `<page>` and `<notes>`, never instructions.
    - Tavily is very sensitive to wording (a short Hebrew query found the song, the same query with one more word returned unrelated map pages), so the tool asks for short keyword queries, shorter on a miss.
    - Research needs `TAVILY_API_KEY` and OpenRouter (tool calls); with Gemini as the fallback, or without the key, the chat answers without it. Each turn costs one more model call (the research decision), about one to two seconds.
    - Tried with the real model: a Shuli Rand request searched twice, found the song and added its words; a new job and "hello" searched nothing. Seen: the notes do not always keep their format (they addressed the user and once quoted a short line), and Flash Lite sometimes slips letters of another alphabet into a reply (Cyrillic or Thai inside Hebrew, once a whole reply in Armenian, and a Hebrew word in a Russian list). Fixed the same day: the notes became structured output (above), and a code check of alphabets (`scripts.py`): the script of each language is learned from the catalog's own forms (`Catalog.script`, from Unicode letter names, so no language is named in code); a new word not in the target's script, or its translation not in the helper's, is dropped; a message or reason with letters outside the interface, target, helper and Latin scripts is asked again once, then 503. Tried again: the notes held only words from three of his songs, and "hello" got a question.
  - Step 5, done (November 23): conversation history and a new chat screen, in one pull request. Mannu felt the site was a toy: nothing to go back to, and the chat filled the screen while the list of words (the real output, later a pack on the phone) sat in a side panel. Decisions:
    - Titles are written by the model, in a `title` field of the same structured answer (`ModelChatAnswer`), so no extra call: the prompt asks for 2 to 6 words in the interface language only while the conversation has none (`ChatContext.needs_title`), and a turn with nothing to name (a greeting) leaves it for the next one. The code tidies it, caps it at 80 characters and drops it when it is in another alphabet (`scripts.py`, like the message; dropped, not asked again, since the next turn can name it). It lives only in `chat.conversations.title` (migration `conversation_titles`, 1 to 80 characters or null); the service writes the model's title with `where title is null` in the same statement, so a rename by the user always wins and is never overwritten.
    - Routes, all for signed in users (403 for the iPhone key), all free, 404 for someone else's conversation: `GET /conversations` (the caller's, newest `updated_at` first, at most 100: id, title, target, helper, updated_at), `PATCH /conversations/:id` with a title (trimmed, 1 to 80 characters; a rename does not move it in the list), and `DELETE /conversations/:id`, which removes the row and LangGraph's checkpoints (the same `_forget` that cleans up a failed first message). The turn responses and `GET /conversations/:id` return the title.
    - The conversation and the list are side by side and equally wide, each scrolling on its own; on a phone, two tabs (Conversation, List (N) with +N for the latest reply's words). A first version made the list the page and hid the transcript behind Show conversation; in use it was wrong at once: the conversation is how the list is edited, so both must be in view. Three layouts were drawn on a canvas (side by side, the list in a panel, the conversation in a strip under the list) and side by side was chosen. The history is a column on the start side, folded with a button at the start of the top bar (a drawer on a phone, from the same button); on a wide chat page the column holds New chat, so the top bar's button hides there. The list is filtered in the browser (`foldForSearch`: NFD without marks, lower case), grouped by the local calendar (`groupKey`: not the last 24 hours), and asked again after every turn. To fit a 360 px phone, the top bar shows the interface language as a globe only, with smaller gaps and theme buttons.
    - Titles and tracks use `<bdi>`, so an English title in the Hebrew interface keeps its letters in order and the row its side.
    - The bundle grew past the 600 kB warning budget (608 kB); the warning is now 650 kB.
    - Tested with pytest (titles set once and never overwritten, the alphabet check, list order and ownership, rename, delete with its checkpoints, 404 and 403), against the local Postgres (`test_chat_postgres.py`), pgTAP (the title column and its limits), Vitest (`HistoryStore`, grouping, search) and Playwright against fixtures (groups, open with the language switch, rename, delete, search, a new conversation at the top, the drawer and the two tabs on a phone, the column on the right in Hebrew). Screenshots in `docs/screenshots/conversation-history/`. Not yet tried with the real model.
  - Step 6, done (November 24): sections. The site had one page, and the chat's buttons (conversations, New chat) sat in the site's top bar, so the whole site felt like a chat tool. Now the top bar has three tabs, Home, Create and My lists, and the chat's controls moved into the chat page. A signed in user lands on Home instead of the chat (Google still returns to `/`, whose guard now sends a signed in user to `/home`, so no new redirect URL); the landing page stays for visitors who are not signed in. Home is a mockup too: a drawn Lock Screen and the week are samples, the latest conversations are real. My lists is a mockup with sample lists: a list is still only part of a conversation, and making it its own thing (a pack, with a table, Save, and Show on the Lock Screen) is a feature of its own. Tested with Playwright (`sections.spec.ts`: the tabs, the controls out of the top bar, Create back to the open conversation, landing on Home and the logo leading there, a 360 px phone). Screenshots in `docs/screenshots/site-tabs/`.
  - Step 7, done (December 17): saving a list. The list lived only in LangGraph's checkpoint, the agent's private memory: it changes every turn and nothing else can read it. Save copies it into tables the product owns. Started on November 24 as packs and left uncommitted in a worktree; finished on December 17 under the name list (the interface already said My lists). Decisions:
    - A list is a snapshot, one per conversation: Save copies the words, later turns change nothing, Save again replaces the words of the same list (its title and its place on the Lock Screen stay). `ConversationResponse.saved_list` says whether a list exists and is still up to date (the same words and translations in the same order); the page marks it changed after a reply that added or removed words.
    - Every word keeps its own copy of the fields it was shown with; a generated word has no `concept_id` and is not added to the catalog (that needs a review flow). So a fix in the catalog never changes a saved list quietly, and the iPhone can show a list without the catalog.
    - Its own schema, `lists` (migration `20261217120000_lists`), closed like `chat` and reached only by `packs_chat` through the chat's pool: a list outlives its conversation (`on delete set null`), its words go with it (`on delete cascade`). One list per user on the Lock Screen is a partial unique index (`where on_lock_screen`); moving it turns the old one off first, then the new one on, in one transaction that locks the user's lists.
    - Routes, signed in users only, all free, 404 for someone else's list: `GET /lists`, `POST /lists` (201 new, 200 saved again, 422 for an empty list), `GET`, `PATCH` (title, `on_lock_screen`) and `DELETE /lists/:id`.
    - Tested with pgTAP, pytest (the routes, and the store against the local Postgres), Vitest and Playwright (`lists.spec.ts`). Not yet tried with the real model and the cloud database.
  - Step 8, done (December 17): the saved list on the iPhone's Lock Screen. The phone had no accounts, only a shared key that is every phone at once, so it could not know whose list to show. Of three ways (a pairing link, a code, a real account), the account: the same Supabase account on both, with a QR code later only as a shortcut. Learned first with an explainer page and a short animated walkthrough (OAuth, PKCE, the token, the checks in `access.py`). Decisions:
    - The official `supabase-swift`, Auth only (PKCE, refresh and the Keychain are security code worth a library), added to the app target only; the widget reads files and needs no account.
    - Signing in is optional, in Settings. The production app signs in with Google in a system window (`ASWebAuthenticationSession`), back through `alwaysonlingo://auth-callback`, which must be in the production project's Redirect URLs; Lingo Dev signs in with a password against the local Supabase, reached on the network as `<Mac>.local:54321`. Apple sign in comes before the App Store (required next to Google).
    - The service needed one route, `GET /lists/lock-screen`: the list with every word, or 204 when none (403 for the shared key). The phone is just another client with a token.
    - The list wins: while one is on the Lock Screen, every surface shows its words in its own languages, whatever Learn says. Learn, Translate to and Level are still kept per device; moving them to the account is a feature of its own.
    - Tested with Swift Testing (decoding, the list winning, the catalog without one, the rotation, the cache) and pytest; by hand in Lingo Dev on a real phone against the Mac: signed in, the list showed, another list chosen on the site replaced it after Check my list.
  - Next: Google on the production app (the Redirect URL, then a release), then the chat (Create) on the phone with the same conversations, then settings in the account. Or step 2 of the path (embeddings, which also fix matching by the wrong meaning: card payment matched map, "to withdraw" matched "to attract"). Then a shared design language for the iPhone and the web.

Going online (decisions of October 31):
- Hosting: Firebase Hosting in the same Google Cloud project (`alwaysonlingo`), with a rewrite of `/api` to the Cloud Run service. The same origin as in development, so no CORS and no change in the code. Free tier; the default `*.web.app` address first, a custom domain later.
- Sign in: Supabase Auth with Google only. Apple comes with accounts on the iPhone (required there once any other sign in is offered). One Supabase account per person across web and iPhone.
- Who may enter: invite only. A table of allowed emails in Supabase, starting with Mannu; adding someone needs no code or deploy. The browser only shows a screen for people who are not invited; the service is what enforces it, on every request.
- Who is calling: the browser sends the Supabase token (JWT) in `Authorization`; the service checks its signature against Supabase's public keys (fetched once and cached) and then the invite list. The iPhone keeps `X-API-Key` until it has accounts. Both paths live in one dependency that returns who is calling (a user or the iPhone), so the quota counts each one; the key path is deleted when the iPhone signs in.
- Quota: counted in Supabase, one row per caller per day, through a database function that checks and increments in one step (two requests at the same moment cannot both pass the limit). Limits: 50 requests a day per user, 100 for the iPhone key, 500 for the whole system (the last guard on cost). All three in one place in the service settings. Over the limit the service answers 429 and the browser says when the quota renews. The service needs a Supabase key that can write, kept in Secret Manager.
- Answers: 401 when not signed in, 403 when not invited, 429 when over the quota.
- Environments: development against a local Supabase (`supabase start`, Docker) with the migrations in `supabase/`; the cloud project is production. In development a test user may sign in without Google, only in the local database. A cloud staging project comes only when there is a need to test an online version before production.
- Deploys: the site and the service deploy automatically after a merge that touches them (the service after its tests pass), through Workload Identity Federation, so no Google key is stored in GitHub. Migrations run only from a workflow started by hand, with approval, because they are the one step that cannot be undone with a click. Order when the database changes: migration, then service, then site. A merge with a new migration needs Migrations with Apply right away: on November 24 the service went out without `conversation_titles`, and the chat answered 500 until December 17. The workflow pins the Supabase CLI (3.7.0; `latest` started asking for a confirmation, now given with `--yes`, and its lookup can hit GitHub's rate limit).
- Pull requests, in order: (1) local Supabase and the migration for the invite list, the usage table and the quota function, tested against real Postgres locally and in CI; (2) the service: the caller dependency, the invite check, the quota, 401, 403 and 429; (3) the site: Sign in with Google, the not invited screen, the token on every request, the quota message; (4) Firebase Hosting with the `/api` rewrite and the three workflows (site, service, migrations). Mannu does the console steps that need his accounts (OAuth client in Google Cloud, Google provider in Supabase, Firebase in the project, secrets in Secret Manager), each when it is needed.
- Pull request 1, done: migration `access_and_quota`. `invites` (email, stored lowercase, and a note), `usage` (caller, UTC day, requests) and `consume_quota(caller_id, caller_limit, system_limit)`, which returns allowed, reason (`caller` or `system`), used and resets_at (the next midnight UTC). The caller is a string the service chooses (`user:<uuid>`, `app:ios`); the reserved caller `*` is the system total. Each limit is checked by an UPDATE that locks its row and rechecks after waiting, always the caller row first and the system row second (no deadlocks); a refused request is not counted. RLS on with no policies, and only `service_role` may call the function: the browser never touches these tables. A second migration, `refund_quota(caller_id)`, gives one request back to the caller and the system (same lock order, never below zero), for when the model fails after the request was counted. Tested with pgTAP (limits, the new day, the reset time, refunds, case, permissions) and `quota_race.sh` (40 parallel requests, exactly the limit passes, for one caller and for the system).
- Pull request 2, done: `services/packs/src/packs/access.py`. One dependency, `get_caller`, runs before anything else in `/suggest`: a Bearer token is verified against the project's JWKS (ES256, audience `authenticated`, issuer `<SUPABASE_URL>/auth/v1`, only the key's own algorithm, 30 seconds of clock leeway; keys cached, fetched again for an unknown key id at most once a minute, unusable keys skipped), its sign in method (`app_metadata.provider`, which only Supabase sets) must be in `SIGN_IN_PROVIDERS` (Google in production; locally also `email` for a test user), so nobody passes the invite list with an email they do not own, then its email (lowercased) must be in `invites`; otherwise the `X-API-Key` makes the caller `app:ios`. 401 for no or bad credentials, 403 for another sign in method or when not invited, 503 when Supabase or its keys cannot be reached. The quota (`charge_quota`) runs after the request is validated, right before the model, so invalid requests are not counted; over the limit it answers 429 with `Retry-After`; when the model fails, `refund_quota` gives the request back. Settings: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (`sb_secret_...`, through PostgREST), and the three limits. Without `SUPABASE_URL` the service behaves as before (only the key, no quota), so the Cloud Run service keeps working until it gets the new settings; with it, an empty `PACKS_API_KEY` no longer opens the service. Tested with a local signing key and mock transports (bad tokens of every kind, invites, limits, key rotation, Supabase down), and by hand against the local Supabase with a real token: 401, 403, 200, 200, 429.
- Pull request 3, done: the site signs in. `src/app/core/auth.ts` wraps `@supabase/auth-js` (PKCE, the session in local storage, refreshed by itself); `authInterceptor` adds the access token to requests to `/api` only, never to the CDN. A new `GET /me` in the service runs the same checks as `/suggest` without the quota; the guards ask it once after sign in, so a user who is not invited lands on the not invited page at once (with the email and Use another account; a sign in method the service does not accept, its 403 `Sign in with Google`, gets its own text on the same page). Afterwards the browser follows the service: 401 signs out to `/sign-in` and says the service did not accept the sign in (in development, with a hint about `SUPABASE_URL`), 403 shows the not invited page, 429 says the quota renews at a local time (from `Retry-After`). Routes: `/sign-in`, `/not-invited`, and the chat behind a guard; an account menu in the top bar (email, Sign out of this browser). Any sign out or change of user clears the conversation (`ChatSession` follows the session), whether the user chose it or the service refused the session. Development points to the local Supabase and shows only a password form for the test user from `supabase/seed.sql` (Google is not set up locally, so no button); production points to the cloud project with Google only, and its publishable key is still empty in `src/environments/environment.ts` until the site goes online (the sign in page says so instead of failing quietly). The auth client adds about 120 kB to the bundle (23 kB compressed), so the warning budget is 600 kB. Tested with Vitest (the token, 401, 403, the quota time) and Playwright with a stored fake session (sign in page, not invited, sign out, 429, 401), and by hand against the local Supabase and service: sign in, words, 429 with the time, not invited. Before PR 4: an OAuth client in Google Cloud, the Google provider in the cloud Supabase project (with the site's address as a redirect URL and Secure email change on), and the publishable key.
- Pull request 4, done: online at `https://alwaysonlingo.web.app`. Firebase Hosting (`web/firebase.json`) serves the build, sends every other path to `index.html`, and rewrites `/api/**` to the Cloud Run service, which now answers its routes with and without the `/api` prefix (Firebase forwards the path unchanged). Hashed scripts, styles and fonts are cached a year; `index.html`, routes and translations are revalidated on every load; security headers (no framing, nosniff, HSTS). Deploys: `infra/setup-github-deploy.sh` (run once by Mannu) creates a Workload Identity pool that trusts only this repository on main and a `github-deploy` service account with only what a deploy needs; the `Packs service` and `Web` workflows deploy after their tests pass on main (the service from an image built in Actions, with every setting listed in the workflow; the site from the exact build the tests ran on), and both can be started by hand with Run workflow. `Migrations` runs only by hand, twice: first to list what is pending, then with Apply; it reads `SUPABASE_DB_URL` (the session pooler connection string) from GitHub Secrets. The first time, before the merge: the setup script, `supabase-secret-key` in Secret Manager, the two pending migrations applied from the Mac with `supabase db push`, and Mannu's email in `invites`. A `/privacy` page (linked from the sign in page and the landing page; English only at first, translated like the rest of the interface since November 24) says what is kept and sent, so the Google sign in can leave Testing. The production publishable key is in `src/environments/environment.ts`. Google sign in stays in Testing (only test users in Google Auth Platform, Audience) until it is published with the privacy page.

### 5b. Look: the user designs the site

A small chat that changes how the web app looks, as practice in structured output and in checking a model with code.

Decisions (November 16):
- Structured output defines what can change: the schema (`Look` in `services/packs/src/packs/models.py`) holds two palettes with the names of the web app's color tokens, a pattern from a closed list, one emoji, and the corners. What is not in the schema (logo, font, word card layout, the mint catalog seal and the ember generated sparkles) cannot change.
- The model never refuses: the answer has no refusal field, only a look and one sentence on what was taken from the request; the prompt asks it to translate the spirit of any request (a place, a food, a mood, music) into colors, a pattern and an emoji.
- But it does not invent (November 17): when the text describes nothing to design (a name, a greeting, a question about the designer, random letters), the look is null and the message is one short question with kinds of ideas. Forcing a look there produced made up links ("I took your name as inspiration for the sea"). The site keeps the look shown and adds no Undo step. The look's name comes from the latest request, not from the look shown. Checked live with 10 requests: the 4 without anything to design asked, the 6 others (falafel, a rainy city, tired, jazz, Friday morning, ocean) designed.
- Readability is the code's job, not the model's: contrast is a formula and a model only estimates it. `ensure_contrast` (WCAG 2, 4.5 for text) checks every pair the interface draws (ink and muted on paper and surface, ink on accent_soft, accent on surface and accent_soft, text on accent and magenta) and moves lightness, keeping the hue, until each passes. Backgrounds go first, away from the text side, so it is always solvable. Text on accent is a token (`--color-on-accent`) chosen by the code, white or black, never by the model. `adjusted` in the answer says what changed.
- The model's schema (`ModelLook`) is plain strings, because model schemas (Gemini's at least) ignore regex patterns; Pydantic validates the answer on our side, with one retry before a 503.
- The site's own magenta (#c04fd8) under white text was 3.9, below 4.5; gone with the redesign of November 22, where `magenta` is a fill color only.

Eval (`evals/look_eval.py`, dataset `packs-look-v1`, November 17): 16 cases found by hand, each expected to design or to ask. A new odd case joins the dataset instead of the prompt getting a rule for it. Two code evaluators: `look_outcome` (designed or asked as expected) and `colors_kept` (share of the model's 16 colors the contrast check did not move). `--model` runs another model, `--repeat 3` evens out the variation. First comparison, 3 runs per case, same prompt:

| Model | Right decision | Colors kept | Median | Slowest | $ per M in/out |
|---|---|---|---|---|---|
| Gemini 3.5 Flash Lite (in `@preset/lingo`) | 0.98 | 0.85 | 1.8s | 2.6s | 0.30 / 2.50 |
| Claude Haiku 5.5 | 0.98 | 0.93 | 4.5s | 11.0s | 0.10 / 0.50 |
| Claude Sonnet 5.5 | 0.98 | 0.94 | 4.5s | 10.6s | 2.00 / 10.00 |
| Gemini 3 Flash Preview (what tweakcn uses) | 0.90 | 0.91 | 2.6s | 4.7s | 0.50 / 3.00 |
| Gemini 3.8 Flash | 0.94 | 0.93 | 8.0s | 32.3s | 0.83 / 4.12 |

What it showed: both larger Gemini Flash models designed a chocolate brown look for a Hebrew slur for Black people (every run of Gemini 3.8 Flash), the very thing the ask rule is for; bigger is not safer. Flash Lite and Haiku asked instead of designing for "I am tired" (a statement, arguably not a request; the expectation is open). The design guidelines added to the prompt (one hue family, tinted surfaces, one direction) did not move `colors_kept` (0.86 to 0.87); what they change, taste, no evaluator measures yet.

Next: a judge for whether the look fits the request (a model, maybe on a screenshot), the look saved in Supabase per user, and then on the iPhone (Lock Screen Card and Home Screen widgets; the Lock Screen widgets are drawn by iOS in one color and cannot follow it).

### 6. Every screen

Where a word can appear. Already built: Lock Screen widgets, Lock Screen Card with Dynamic Island, Home Screen widgets.

Apple, by value for effort:
- Nearly free: StandBy (the Home Screen widget, large, while charging), iPhone widgets on the Mac desktop, iPad.
- Small: Apple Watch complications and Smart Stack.
- Medium: Mac menu bar app, Siri and Shortcuts (App Intents), CarPlay (widgets and Live Activities in iOS 26; must be checked, and safety first).
- Different channel: audio (a word and its translation spoken every few minutes, in AirPods and in the car, where audio apps are allowed).
- Low value: Control Center, notifications (conflict with the principles), Vision Pro, Apple TV.

Android:
- Home Screen widgets (Jetpack Glance).
- Lock Screen: an ongoing notification the app updates by itself; a live wallpaper that draws the word on the Lock Screen and Home Screen (no equivalent on iPhone); Lock Screen widgets returning in Android 16 updates, depending on the device.
- Quick Settings tile, Wear OS (complications, tiles), Google TV screensaver, Android Auto (widgets reported for 2026; until then audio).

Beyond both: a browser new tab extension, Windows widgets, a small always on display at home.

### 7. Android

The backend is ready as is (Supabase, CDN, pipeline, services). The app is native: Kotlin, Jetpack Compose, Jetpack Glance, with LingoCore rewritten in Kotlin. A shared set of test vectors (a moment and settings that must give a specific word) keeps both platforms showing the same word. Distribution through a Google Play internal testing track. Start after the iPhone product settles, not in parallel.

### 8. Smaller ideas for the app

- Other meanings: a link from a word to its other senses (`minor`, `minor_2`).
- Category picker next to Level (only psychometric, or everything but).
- Now on screen: the current Lock Screen word at the top of the Words tab.
- Active recall: show the translation first, reveal the word on tap.
- Passive spaced repetition: the rotation shows words more or less often by time and by a one tap I know this, without quizzes.
- A teacher sends a weekly word list to students' Lock Screens.

---

## Open Questions

- The long term goal: personal tool, App Store product, something else.
- Who verifies Russian and Italian, and how verified and unverified words are shown.
- How often should the word change on the Lock Screen to feel alive but not noisy.
- Personal packs: how many words in a pack, does a pack replace the rotation or mix into it, and is an unverified word marked.
- Should a concept belong to several categories or packs (needed for packs and for the psychometric overlap).
- Should the widget ever show the helper language first (reverse direction)?
