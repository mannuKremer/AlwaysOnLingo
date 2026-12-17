# AlwaysOnLingo

Personal vocabulary, everywhere. An AI picks the words that matter to the user (from an intent, a story, an article, a photo), matches them against a verified catalog, and ambient exposure puts them in front of the user all day, starting with the iPhone Lock Screen. No sessions, no streaks, no obligation. The site and the phone are one product with one account: a feature is built on the site first, then comes to the phone.

Two goals, both real: a product experiment (does a word seen fifty times a day stick?), and a way for Mannu to learn AI engineering with the industry's real tools inside a real product. Build the smallest thing that answers the next question; keep the data model ready to grow.

This file is the map. Details live in `docs/`, read when the task needs them:

| Read | When |
|---|---|
| `docs/product.md` | Vision, what exists today, open questions. Before designing a feature or a screen |
| `docs/naming.md` | The name of every thing in UI, code and docs. Before naming anything |
| `docs/architecture.md` | Data model, content flow, services, stack |
| `docs/roadmap.md` | What may come next |
| `docs/decisions/` | Why things are the way they are, per feature, with dates: `word-packs.md` (packs service, evals), `web-app.md` (chat, history, lists, sign in, going online), `look.md` |
| `docs/releasing.md` | TestFlight, Xcode Cloud, release tags |
| `web/README.md`, `services/packs/README.md` | Running and deploying each part |

## Core concepts

- Concept: one meaning ("cat", "water") with a form in each language it has. No language pairs in the data. One word with several meanings is several concepts (`address`, `address_2`). A concept may lack languages; it then never appears in those tracks.
- Track: target language (being learned) plus helper language (already understood). The same concepts serve every track.
- No code may know about a specific language or assume a fixed pair.
- Every surface asks `ContentStore` for the card at a moment: same settings and same moment means the same word.
- Content: Supabase is the source of truth; the content pipeline writes to it and publishes approved forms to the CDN; the app downloads newer versions itself.

## Repository map

- `AlwaysOnLingo/` iPhone app (SwiftUI). `AlwaysOnLingoWidget/` Word Widget and Lock Screen Card. `LingoCore/` Swift package shared by both (models, content store, rotation, sync, settings).
- `web/` Angular web app (sign in, Home, Create chat, My lists, Site settings). API types generated from the service.
- `services/packs/` Python FastAPI service on Cloud Run: suggest, chat with memory (LangGraph), research, look, lists. `main.py` builds the app, `routes/` are thin routers, the logic never imports FastAPI.
- `supabase/` migrations, `seed.sql` (local test user), pgTAP tests.
- `content-pipeline/` Node and TypeScript: add, import, check, publish content.
- `.github/workflows/` CI, deploys, publishing, release tags. `infra/` one time cloud setup. `ci_scripts/` Xcode Cloud scripts.
- `docs/` everything that does not need to be read on every task.

## Commands

- LingoCore: `cd LingoCore && swift test`
- Web: `cd web && npm start` (port 4200, proxies `/api` to 8001), `npm test`, `npm run lint`, `npm run format:check`, `npm run e2e`, `npm run i18n:check`, `npm run api:types` (after a service model changes)
- Packs service: `cd services/packs && uv run python run.py` (port 8001), `uv run ruff check . && uv run ruff format --check . && uv run pytest -q`
- Database: `supabase db start`, then `supabase test db`
- Content: `cd content-pipeline && npm run check`, `npm run add`, `npm run publish-content`, `npm run release`

## How we work

- Mannu decides; the agent proposes, builds and explains. Alternatives are explained in words, without code.
- Learning comes before speed. The first time a technique appears (LangGraph, embeddings, an agent, streaming, ...), teach it first: the problem it solves, the concepts, a tiny example, then the product code in small chunks with a stop after each. The second time, just build it and explain only what is new.
- Before starting work, check the branch: if it was already merged, start a new `claude/<feature>` branch from `origin/main`. Changes reach main through a pull request that Mannu merges. Mannu pushes.
- Commit only when Mannu says yes to that specific commit. Approving a plan or asking for a change is not a yes. Message: one or two sentences with an area prefix (`Web: ...`, `iOS, Packs: ...`), author `mannukremer <mannukremer@gmail.com>`.
- At the end of every feature: tests, a commit, and in the same commit an update to the docs: What Exists Today in `docs/product.md`, new names in `docs/naming.md`, the decisions in the feature's file in `docs/decisions/`. Touch this file only when a rule, a concept or the map changes; keep it short.
- New words: a TSV file in a pull request. CI validates it; merging publishes it.
- Names are spelled out in code, routes and UI (`/conversations/:id`, not `/c/:id`). One name per thing, from `docs/naming.md`.
- The web app is a product with several places (Home, Create, My lists, later Practice), not a chat tool. Design for that.
- Web components keep their markup in a `.html` file next to the `.ts` (`templateUrl`), never inline. Signals for state, single quotes, Prettier.
- Secrets never enter the repo or the chat. The repo may become public: nothing here should be a secret.
- Code comments in English only. Answer Mannu in the language he writes in.
- One conversation per feature or topic.

## Design principles

1. Always on, never demanding. Present all day, asks for nothing.
2. One glance, one word. Anything on the Lock Screen is understood in under two seconds.
3. Correctness over quantity. A wrong translation shown 50 times a day is worse than no word. Unverified content is marked.
4. Generic in the model, specific in the product. The code knows many languages; the user sees one track.
5. Decide late. When real usage has not answered a question, leave it open and write it down in `docs/product.md`.

## Hard rules

- Clients hold no secrets and no business logic beyond display; whatever decides is written once in the service.
- No AI endpoint is open without a signed in user and a per user quota.
- Never hardcode bundle ids or App Group ids; LingoCore reads them from Info.plist. The Word Widget and the Lock Screen Card only read settings.
- Request and response shapes are defined once as Pydantic models in the service; the web app and Swift follow them.
- A merge with a new migration needs the Migrations workflow with Apply right away. Order: migration, service, site.
- No third party dependency in the app unless clearly justified.
