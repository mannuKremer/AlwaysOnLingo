# AlwaysOnLingo

Vocabulary through constant, ambient exposure. A word and its translation live on the iPhone Lock Screen and change every few minutes. No lessons, no streaks, no notifications: you learn by glancing at your phone, dozens of times a day.

Built for one real user first (me), and built the way a product team would build it: a content backend, a CDN, CI, automated content publishing and deploys, releases to TestFlight without touching a Mac, and an AI service that turns what you write into the words that matter to you.

<!-- Screenshots: Lock Screen Card, Lock Screen widget, word list, word detail, settings -->

## What it does

- Lock Screen Card: a full width designed card on the Lock Screen and in the Dynamic Island (a Live Activity).
- Word Widget: Lock Screen and Home Screen widgets that rotate on their own, on a timeline built hours ahead.
- Any language pair: choose what to learn and what to translate into (Hebrew, English, Russian, Italian today). Hebrew is right to left; transliteration depends on the language you already know.
- Levels and favorites: Basic, Intermediate, Advanced, or only the words you starred.
- Word detail: pronunciation with the built in iOS voices (offline), related words in the same category, the word in every language.
- Search across word, translation and transliteration, ignoring case and accents.
- Content updates over the air: new words reach the app from a CDN, verified by checksum, with a bundled copy as the offline fallback.

On the web, at [alwaysonlingo.web.app](https://alwaysonlingo.web.app) (invite only for now):

- Describe a situation ("I'm moving to Haifa", "a doctor's visit in Moscow") and get the words for it as cards: green for a word from the verified catalog, orange for one the model generated.
- Sign in with Google, a daily quota per person, and an interface in English, Hebrew, Russian and Italian.

Every surface shows the same word at the same moment: rotation is a pure function of the clock, so the widget, the Lock Screen Card and the app agree without sharing state.

## Architecture

```mermaid
flowchart LR
    subgraph Content
        TSV[Word batches<br/>TSV in a pull request] --> CI[GitHub Actions<br/>validate, then publish]
        CI --> DB[(Supabase<br/>Postgres)]
        DB --> CDN[Supabase Storage + CDN<br/>immutable concepts/vN.json<br/>+ manifest.json]
    end
    subgraph App
        CDN -->|sync on open and<br/>in background refresh| Cache[App Group cache]
        Cache --> Store[LingoCore<br/>ContentStore + WordRotation]
        Store --> iOSApp[iPhone app]
        Store --> Widget[Word Widget]
        Store --> Card[Lock Screen Card]
    end
    subgraph Personal[Words for you]
        Browser[Web app<br/>Angular] -->|sign in| Auth[Supabase Auth<br/>Google]
        Browser -->|/api| Hosting[Firebase Hosting]
        Hosting --> Packs[packs service<br/>FastAPI on Cloud Run]
        iOSApp -->|Create tab| Packs
        Packs -->|invite list, daily quota| DB
        Packs -->|suggest words| Model[Gemini]
        Packs -->|verify against| CDN
    end
    subgraph Release
        PR[Pull request] --> Check[Xcode Cloud: Check<br/>build every PR]
        Button[Release button<br/>GitHub Actions] --> Tag[release_N tag]
        Tag --> XC[Xcode Cloud: Release<br/>archive + sign]
        XC --> TF[TestFlight]
    end
```

Content model. Content is stored as concepts, not word pairs: one meaning with a form in each language it has. A track (target language plus helper language) is chosen in the app, so adding a language means adding one form per concept, and no code knows about a specific language.

Content flow. Supabase is the source of truth. A Node and TypeScript pipeline adds batches, imports bilingual lists, and publishes approved content as an immutable, versioned JSON file plus a small manifest. The app checks the manifest, downloads newer versions, verifies the checksum and version, and keeps the newer of the cached and the bundled copy.

Words for you. The web app and the Create tab send what the user wrote to the packs service, a Python service on Cloud Run. It checks who is calling (a Supabase token from the web app, verified against Supabase's public keys and an invite list, or an API key from the iPhone), counts a daily quota in Postgres in one atomic step, asks the model for words, and checks each one against the verified catalog. The model sits behind one small interface, so Gemini today can become Claude tomorrow.

Deploy flow. A merge to main that touches the site or the service deploys it after its tests pass, from GitHub Actions to Firebase Hosting and Cloud Run. Google trusts GitHub through Workload Identity Federation, so no Google key is stored anywhere. Database migrations are the one step that cannot be undone with a click, so they run only by hand: a dry run first, then apply.

Release flow. Changing and releasing are separate. Every pull request is built by Xcode Cloud before it is merged. A release is one tap on a GitHub Actions workflow (also from the GitHub app on the phone): it tags main, Xcode Cloud archives, signs, numbers the build and sends it to TestFlight.

## Repository

| Path | What |
|---|---|
| `AlwaysOnLingo/` | The iPhone app (SwiftUI) |
| `AlwaysOnLingoWidget/` | Widget extension: Word Widget, Lock Screen Card, shared card design |
| `LingoCore/` | Local Swift package shared by the app and the widget: models, content store, rotation, search, sync, settings. Tested with Swift Testing |
| `web/` | The web app (Angular): a chat that turns a situation into word cards, and the workbench for the agentic work |
| `services/packs/` | The packs service (Python, FastAPI): text in, words out, with sign in checks, a quota and evals |
| `content-pipeline/` | Node and TypeScript tools: add, import, validate, publish |
| `supabase/` | Database config, migrations and database tests (pgTAP) |
| `infra/` | One time cloud setup as scripts |
| `.github/workflows/` | CI, content publishing, deploys, migrations, release tags |
| `AGENTS.md` | The map for AI agents (Claude Code, Codex): concepts, rules, commands; `CLAUDE.md` imports it |
| `docs/` | Product, naming, architecture, roadmap and the decisions behind each feature |

## Stack

SwiftUI, WidgetKit, ActivityKit, BackgroundTasks · Swift Testing · Supabase (Postgres, Auth, Storage, CDN) · Python, FastAPI, Pydantic, Gemini, LangSmith · Google Cloud Run, Secret Manager · Firebase Hosting · Angular, Tailwind · Node, TypeScript · GitHub Actions · Xcode Cloud · TestFlight

No third party dependencies in the app.

## Two apps on one phone

Debug builds install as Lingo Dev (orange icon, its own bundle id and App Group), Release builds as AlwaysOnLingo. Both live side by side, so experiments never touch the app I use every day.

## Running it

1. Open `AlwaysOnLingo.xcodeproj` in Xcode 26 or later.
2. Pick the `AlwaysOnLingo` scheme and an iPhone, then Run. Debug builds the Lingo Dev variant.
3. LingoCore tests: `cd LingoCore && swift test`.
4. The packs service: see `services/packs/README.md`.
5. The web app: see `web/README.md`.

The app ships with a bundled copy of the content, so it works offline and without any keys. The content pipeline needs a Supabase project; see `content-pipeline/README.md`.

## Built with Claude

Most of this project was built together with Claude (Anthropic), from the Mac and from the phone: Claude proposes and writes the changes on `claude/` branches, I review and merge, and CI and Xcode Cloud check every step. `AGENTS.md` and `docs/` are the shared memory that keeps decisions consistent across conversations.

## Where it is going

The experiment comes first: do words seen on the Lock Screen all day actually stick? Next: the web chat becomes a real conversation that streams its answers and remembers, and a list of words becomes a personal pack that rotates on the Lock Screen (words for your job, your move, an article you read). Later: more screens (Watch, Mac, StandBy, CarPlay) and Android.
