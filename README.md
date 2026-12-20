# AlwaysOnLingo

Vocabulary through constant, ambient exposure. A word and its translation live on the iPhone Lock Screen and change every few minutes. No lessons, no streaks, no notifications: you learn by glancing at your phone, dozens of times a day.

Built for one real user first (me), and built the way a product team would build it: a content backend, a CDN, CI, automated content publishing and deploys, releases to TestFlight without touching a Mac, and an AI service that turns what you write into the words that matter to you.

This is a personal and portfolio project: I use it every day, and the site is invite only. It is not a commercial product.

![Create: a conversation on the left, the list of words it built on the right](docs/screenshots/conversation-history/wide.png)

<!-- Screenshots to add: Lock Screen Card, Lock Screen widget, word list, word detail -->

## What it does

- Lock Screen Card: a full width designed card on the Lock Screen and in the Dynamic Island (a Live Activity).
- Word Widget: Lock Screen and Home Screen widgets that rotate on their own, on a timeline built hours ahead.
- Any language pair: choose what to learn and what to translate into (Hebrew, English, Russian, Italian today). Hebrew is right to left; transliteration depends on the language you already know.
- Levels and favorites: Basic, Intermediate, Advanced, or only the words you starred.
- Word detail: pronunciation with the built in iOS voices (offline), related words in the same category, the word in every language.
- Search across word, translation and transliteration, ignoring case and accents.
- Your own list: sign in with the same Google account as the site, and the list you chose in My lists rotates on the Lock Screen instead of the catalog.
- Content updates over the air: new words reach the app from a CDN, verified by checksum, with a bundled copy as the offline fallback.

On the web, at [alwaysonlingo.web.app](https://alwaysonlingo.web.app) (invite only for now):

- Create: describe a situation ("I'm moving to Haifa", "a doctor's visit in Moscow") and refine the list together in a conversation ("I know кофе", "more spoken"). Green marks a word from the verified catalog, orange one the model generated. Every reply says which words it added and removed.
- Streaming: a turn streams over AG-UI, so the reply shows which step it is on (research, choose, check) and each word joins the list the moment the model writes it and the catalog checks it. Words are grouped by situation, with a More words button, and for words that are easy to confuse the model can draw a comparison card.
- Research: when you ask for words from a song, a book or a topic the model does not know, a small agent searches the web first (at most three searches a turn) and takes the words from what it found.
- Conversations are kept on the server, named by the model, and can be searched, renamed and deleted.
- My lists: save a conversation's list and choose the one that rotates on the iPhone Lock Screen. The phone signs in to the same account.
- Your look: describe a mood or a place and the model designs the site's colors, pattern and emoji; code checks every color pair for contrast and fixes what fails.
- Sign in with Google, a daily quota per person, and an interface in English, Hebrew (right to left), Russian and Italian.

![Home: what is on the Lock Screen now and the latest conversations](docs/screenshots/site-tabs/home-wide.png)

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
        Packs -->|structured output| Model[LLMs via OpenRouter<br/>Gemini as fallback]
        Packs -->|research| Web[Tavily web search]
        Packs -->|conversations, lists<br/>LangGraph checkpoints| DB
        Packs -->|traces, evals| LS[LangSmith]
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

Words for you. The web app and the Create tab send what the user wrote to the packs service, a Python service on Cloud Run. It checks who is calling (a Supabase token from the web app, verified against Supabase's public keys and an invite list, or an API key from the iPhone), counts a daily quota in Postgres in one atomic step, asks the model for words as structured output (Pydantic schemas), and checks each one against the verified catalog. The model sits behind one small generic interface, and models are reached through OpenRouter, so changing the model is a setting.

The chat. Each conversation is a LangGraph graph with a Postgres checkpointer, one thread per conversation. The browser sends only the new message; the service rebuilds the prompt from the saved state every turn. The model answers only with what changes (words to add and remove, words the user knows), never the whole list, so words nobody asked about cannot change by accident. Code then enforces what a prompt cannot: known words stay out, the list is capped, and a word or reply in the wrong alphabet is dropped or asked again. Before answering, a tool calling agent may search the web; its notes go into that turn's prompt only and are never saved. A turn is an AG-UI run: the service streams its steps with LangGraph's stream writer, parses the model's structured answer as partial JSON so each word is reported as soon as it is written, and the Angular client folds the events into the turn with RxJS.

Measuring. Every request is traced in LangSmith. Evals in `services/packs/evals/` run fixed datasets through the real pipeline with code evaluators (does the level match, how many words come from the catalog, did the look designer design or ask when it should, how many colors survived the contrast check), and the same eval compares models on quality, latency and cost.

Deploy flow. A merge to main that touches the site or the service deploys it after its tests pass, from GitHub Actions to Firebase Hosting and Cloud Run. Google trusts GitHub through Workload Identity Federation, so no Google key is stored anywhere. Database migrations are the one step that cannot be undone with a click, so they run only by hand: a dry run first, then apply.

Release flow. Changing and releasing are separate. Every pull request is built by Xcode Cloud before it is merged. A release is one tap on a GitHub Actions workflow (also from the GitHub app on the phone): it tags main, Xcode Cloud archives, signs, numbers the build and sends it to TestFlight.

## Repository

| Path | What |
|---|---|
| `AlwaysOnLingo/` | The iPhone app (SwiftUI) |
| `AlwaysOnLingoWidget/` | Widget extension: Word Widget, Lock Screen Card, shared card design |
| `LingoCore/` | Local Swift package shared by the app and the widget: models, content store, rotation, search, sync, settings. Tested with Swift Testing |
| `web/` | The web app (Angular): Home, Create (the chat, streamed over AG-UI), My lists and Site settings, unit tests with Vitest and end to end tests with Playwright |
| `services/packs/` | The packs service (Python, FastAPI, LangGraph): suggestions, the chat with memory and research, lists, the look, with sign in checks, a quota, tests and evals |
| `content-pipeline/` | Node and TypeScript tools: add, import, validate, publish |
| `supabase/` | Database config, migrations and database tests (pgTAP) |
| `infra/` | One time cloud setup as scripts |
| `.github/workflows/` | CI, content publishing, deploys, migrations, release tags |
| `AGENTS.md` | The map for AI agents (Claude Code, Codex): concepts, rules, commands; `CLAUDE.md` imports it |
| `docs/` | Product, naming, architecture, roadmap and the decisions behind each feature |

## Stack

SwiftUI, WidgetKit, ActivityKit, BackgroundTasks · Swift Testing · Supabase (Postgres, Auth, Storage, CDN) · Python, FastAPI, Pydantic, LangChain, LangGraph, AG-UI, OpenRouter, Tavily, LangSmith · Google Cloud Run, Secret Manager · Firebase Hosting · Angular, Tailwind, Vitest, Playwright · Node, TypeScript · GitHub Actions · Xcode Cloud · TestFlight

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

The experiment comes first: do words seen on the Lock Screen all day actually stick? Next: matching words by meaning with embeddings and pgvector (today matching is by form, so a word can land on the wrong meaning), an agent that builds a list with tools, and evals with simulated users and a model as judge. Later: practice on the web, more screens (Watch, Mac, StandBy) and Android.

## License

The code is under the MIT License, see `LICENSE`.
