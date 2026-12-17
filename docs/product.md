# Product

Why the product exists and what it does today. Linked from `AGENTS.md`; update What Exists Today at the end of every feature.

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
- The site footer links to Privacy (`/privacy`) whether you are signed in or signed out. It appears on every page except Create.
- Sections in the top bar (`Section` in `app.ts`): Home, Create and My lists. The logo leads Home; on a phone the Home tab is hidden and the logo is Home. A signed in user lands on Home (after sign in, and from `/`, which stays the landing page for visitors). The top bar holds the logo, the sections, Site settings and the account; the chat's own controls (the conversations button and New chat) sit in a bar at the top of the chat page, with the conversation's title (New chat as an icon only on a phone). Create links back to the open conversation, so a visit to My lists loses nothing.
- Home (`/home`, `HomePage`): a mockup. A drawn Lock Screen with the date, the time and a sample word, from which list and how often it changes (Change the list leads to My lists); the user's four latest conversations (real, from `HistoryStore`) and New conversation; a sample line on this week; Practice marked Coming soon. A note says what is a sample.
- Save list, at the top of the list in the chat: copies the conversation's list to My lists (`POST /lists` with the conversation id; the service reads the words from the conversation, never from the browser). Afterwards it says Saved in My lists; a reply that changes the words turns it into Save changes, with a line saying the list changed since it was saved.
- My lists (`/lists`, `ListsPage`): the saved lists, the last saved first, as cards (title, track, word count, date, the first six words with their translations, "and N more"), the one on the Lock Screen marked. Show on the Lock Screen (one at a time), Open the conversation (when it still exists) and Delete (asks once more). An empty page says how to make a list, and a note says the iPhone does not show the lists yet. New list opens a new chat.
- Create, one chat screen with memory: describe a situation, get the words, then refine the list together ("I know кофе", "more spoken"). When the request names a song, a book or a topic the model does not know, the service first searches the web for it (Research) and takes words from what it found. The conversation and its list of words sit side by side, equally wide until the user drags the handle between them, each scrolling on its own, under the conversation's title; on a phone they are two tabs, Conversation and List (N), and the List tab counts what the latest reply added (+N). The list (`WordList`) has one compact row per word (the word, its translation, a mint dot for the catalog or an ember dot for a generated word, level bars, a reason written by the model in the interface language, and a Listen button that reads the word aloud with the browser's own voices, `Speech` in `core/speech.ts`, by the catalog's `speechLocale`; like the iPhone, no button when the browser has no voice for the language, rather than a wrong accent), with the words the latest reply added marked New and the ones it removed shown struck through at the end. Every reply is one short sentence plus up to six changes as chips ("and N more"). A vague message (a greeting) gets a question back and changes nothing. A turn streams (Generative UI over AG-UI, since December 18): while it runs the reply says which step it is on (reading up on the topic, choosing words, checking them in the catalog), and each word joins the list as soon as the model has written it and the catalog has checked it, so the first words appear after a second or two instead of all at once at the end. A first answer is small: about 8 words in 2 or 3 situations of the request, which the list shows under their headings (a word's group); the reply offers more, and a More words button under the latest reply asks for it. When words of the list are easy to confuse (cup, mug, glass), the model may add a comparison card to its reply: the words side by side with their translations and when to use each. The first message (`POST /conversations/runs`) moves the page to `/conversations/:id`, which survives a reload (`GET /conversations/:id`); later messages go to `POST /conversations/:id/runs`. The page stays on screen through that move (`SamePageReuse`). Changing Learn or Translate to starts a new conversation; New chat too.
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

## Open Questions

- The long term goal: personal tool, App Store product, something else.
- Who verifies Russian and Italian, and how verified and unverified words are shown.
- How often should the word change on the Lock Screen to feel alive but not noisy.
- Personal packs: how many words in a pack, does a pack replace the rotation or mix into it, and is an unverified word marked.
- Should a concept belong to several categories or packs (needed for packs and for the psychometric overlap).
- Should the widget ever show the helper language first (reverse direction)?
- Is about 8 words the right first answer, and 2 or 3 situations the right split? The model sometimes names the whole topic as a situation ("At the cafe") or leaves one word alone in a third group.
- Does the streamed chat stream in production too? Firebase Hosting's rewrite to Cloud Run may buffer the response; locally it streams.
