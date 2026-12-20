# Roadmap

Candidates in rough order, not commitments. Each one gets its own conversation and, when it grows, its own file in `docs/`.

### 1. Distribution: TestFlight without the Mac

Done: paid team, app in App Store Connect, internal group, and Xcode Cloud (chosen over GitHub Actions for the app build, since it signs by itself and has free build hours in the membership) building every release tag and sending it to TestFlight, started by the Release button in GitHub Actions (see Releasing a Version). A feature requested from the phone reaches the phone without the Mac. Every pull request is built by the Xcode Cloud Check workflow before merging. Later: a public TestFlight link.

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

### 9. A Node.js service for real time work

The Python service decides (AI, lists, quota); a second service in Node.js would carry the work that is about long-lived connections and pushes, where Node is strong. It holds no business logic: whatever decides stays in the Python service.

1. Sync and push. A list saved on the site does not reach the iPhone until the app happens to sync. The service listens to changes in Supabase, sends a silent push through APNs so the Word Widget and the Lock Screen Card refresh (see item 4), and keeps a WebSocket open so other open tabs of the site update at once.
2. The MCP server of item 3.8, written with the TypeScript MCP SDK (the reference implementation): any AI assistant can read the user's lists and words, and add to them, through the same service API.

Later, if there are several agents: a gateway in front of them for AG-UI streams (routing, reconnect, rate limits).

### In progress elsewhere

Items 2 (personal word packs), 5 (the web app) and 5b (the look) have grown into decision logs of their own. Their history and their Next lines live in `docs/decisions/word-packs.md`, `docs/decisions/web-app.md` and `docs/decisions/look.md`.
