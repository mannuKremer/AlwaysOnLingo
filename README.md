# AlwaysOnLingo

Vocabulary through constant, ambient exposure. A word and its translation live on the iPhone Lock Screen and change every few minutes. No lessons, no streaks, no notifications: you learn by glancing at your phone, dozens of times a day.

Built for one real user first (me), and built the way a product team would build it: a content backend, a CDN, CI, automated content publishing, and releases to TestFlight without touching a Mac.

<!-- Screenshots: Lock Screen Card, Lock Screen widget, word list, word detail, settings -->

## What it does

- Lock Screen Card: a full width designed card on the Lock Screen and in the Dynamic Island (a Live Activity).
- Word Widget: Lock Screen and Home Screen widgets that rotate on their own, on a timeline built hours ahead.
- Any language pair: choose what to learn and what to translate into (Hebrew, English, Russian, Italian today). Hebrew is right to left; transliteration depends on the language you already know.
- Levels and favorites: Basic, Intermediate, Advanced, or only the words you starred.
- Word detail: pronunciation with the built in iOS voices (offline), related words in the same category, the word in every language.
- Search across word, translation and transliteration, ignoring case and accents.
- Content updates over the air: new words reach the app from a CDN, verified by checksum, with a bundled copy as the offline fallback.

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
    subgraph Release
        PR[Pull request] --> Check[Xcode Cloud: Check<br/>build every PR]
        Button[Release button<br/>GitHub Actions] --> Tag[release_N tag]
        Tag --> XC[Xcode Cloud: Release<br/>archive + sign]
        XC --> TF[TestFlight]
    end
```

Content model. Content is stored as concepts, not word pairs: one meaning with a form in each language it has. A track (target language plus helper language) is chosen in the app, so adding a language means adding one form per concept, and no code knows about a specific language.

Content flow. Supabase is the source of truth. A Node and TypeScript pipeline adds batches, imports bilingual lists, and publishes approved content as an immutable, versioned JSON file plus a small manifest. The app checks the manifest, downloads newer versions, verifies the checksum and version, and keeps the newer of the cached and the bundled copy.

Release flow. Changing and releasing are separate. Every pull request is built by Xcode Cloud before it is merged. A release is one tap on a GitHub Actions workflow (also from the GitHub app on the phone): it tags main, Xcode Cloud archives, signs, numbers the build and sends it to TestFlight.

## Repository

| Path | What |
|---|---|
| `AlwaysOnLingo/` | The iPhone app (SwiftUI) |
| `AlwaysOnLingoWidget/` | Widget extension: Word Widget, Lock Screen Card, shared card design |
| `LingoCore/` | Local Swift package shared by the app and the widget: models, content store, rotation, search, sync, settings. Tested with Swift Testing |
| `web/` | The web app (Angular): a chat that turns a situation into word cards, and the workbench for the agentic work |
| `content-pipeline/` | Node and TypeScript tools: add, import, validate, publish |
| `supabase/` | Database config and migrations |
| `.github/workflows/` | CI, content publishing, release tags |
| `CLAUDE.md` | The product bible: naming, decisions, how we work, roadmap |

## Stack

SwiftUI, WidgetKit, ActivityKit, BackgroundTasks · Swift Testing · Supabase (Postgres, Storage, CDN) · Angular, Tailwind · Node, TypeScript · GitHub Actions · Xcode Cloud · TestFlight

No third party dependencies in the app.

## Two apps on one phone

Debug builds install as Lingo Dev (orange icon, its own bundle id and App Group), Release builds as AlwaysOnLingo. Both live side by side, so experiments never touch the app I use every day.

## Running it

1. Open `AlwaysOnLingo.xcodeproj` in Xcode 26 or later.
2. Pick the `AlwaysOnLingo` scheme and an iPhone, then Run. Debug builds the Lingo Dev variant.
3. LingoCore tests: `cd LingoCore && swift test`.
4. The web app: see `web/README.md`.

The app ships with a bundled copy of the content, so it works offline and without any keys. The content pipeline needs a Supabase project; see `content-pipeline/README.md`.

## Built with Claude

Most of this project was built together with Claude (Anthropic), from the Mac and from the phone: Claude proposes and writes the changes on `claude/` branches, I review and merge, and CI and Xcode Cloud check every step. `CLAUDE.md` is the shared memory that keeps decisions consistent across conversations.

## Where it is going

The experiment comes first: do words seen on the Lock Screen all day actually stick? Next ideas include personal word packs (words for your job, your move, an article you read), more screens (Watch, Mac, StandBy, CarPlay) and Android.
