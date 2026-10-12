# AlwaysOnLingo: Product Bible

> Single source of truth for product and technical decisions. Read it before writing code or designing a screen. Challenge it when you have a better idea. Update it when the product evolves.

---

## Vision

AlwaysOnLingo teaches vocabulary through constant, ambient exposure. Words and their translations appear on the surfaces the user already looks at dozens of times a day, starting with the iPhone Lock Screen. No sessions, no streaks, no obligation. The language is simply always on.

## Where We Are Honestly

The long term goal is not decided yet. This is an experiment.

The first milestone exists to answer one question: does seeing a word and its translation on the Lock Screen many times a day actually make words stick for the person using it? Everything beyond that is deliberately undecided. Do not build for imagined future requirements. Build the smallest thing that answers the question, but keep the data model ready to grow (see Data Model).

## Inspiration: GeorgianReader

This project grows out of GeorgianReader (`../GeorgianReader`), an app for learning to read Georgian through ambient exposure on Watch, iPhone, Lock Screen and Mac. What carries over:

- Exposure beats sessions. A glance is a learning event.
- Build for one real user first (Mannu), then generalize.
- Never demand attention, never create guilt.
- Simple exposure tracking before any smart scheduling.
- No custom backend while the Apple ecosystem is enough.

What is different: GeorgianReader solves a bounded problem (33 letters). Vocabulary is unbounded, so content structure and, later, spaced repetition matter much more here.

---

## Core Concepts

### Concept, not word pairs

Content is stored as concepts. A concept is one meaning ("cat", "water") with a form in every supported language. There are no language pairs in the data.

```
concept: water   he: מים   en: water   ru: вода   it: acqua
concept: cat     he: חתול  en: cat     ru: кошка  it: gatto
```

Adding a language means adding one more form to each concept. Adding a concept means filling in every language once.

### Track

A track is what the user chooses to see: one target language (being learned) plus one helper language (already understood). The same concept data serves every track.

- Learn Russian with Hebrew: show `ru`, translate with `he`
- Learn Russian with English: show `ru`, translate with `en`
- Improve English with Hebrew: show `en`, translate with `he`

In Milestone 1 the track is chosen in the app and shared with the widget through the App Group. The model must not assume a fixed pair anywhere.

## Naming

One name per thing, used the same way in the UI, the code and this document.

| Name | What it is | In code |
|---|---|---|
| Concept | One meaning in the content, with a form in every language | `Concept`, `Form` |
| Target language | The language being learned ("Learn" in the app) | `Track.target` |
| Helper language | The language already understood ("Translate to" in the app). Each row shows the other row's language greyed out | `Track.helper` |
| Track | Target plus helper language | `Track` |
| Word card | One concept shown in one track: word, translation, transliteration | `WordCard` (data), `WordCardView` (design) |
| Rotation | Which concept is shown when; a pure function of the clock and an interval. Same interval and track means same word | `WordRotation` (default `.standard`, 20 minutes; choices in `intervalChoices`) |
| Word Widget | The WidgetKit widget, on the Lock Screen (small, one color) and the Home Screen (designed card) | `WordWidget` |
| Lock Screen Card | The full width designed card at the bottom of the Lock Screen and in the Dynamic Island. Technically a Live Activity | `LockScreenCardActivity`, `LockScreenCardAttributes`, `LockScreenCardController` |
| Settings | Track, level, only favorites and interval, picked in the app and shared with the widget through the App Group | `SharedSettings` |
| Level | Word difficulty: Basic, Intermediate, Advanced, or All. Stored on each concept (1 to 3); the chosen level is remembered per target language | `LevelFilter`, `Concept.level` |
| Word detail | The full screen for one word in the app: designed card, Listen button, its category in fixed pages of 10 with the open word highlighted (tapping another swaps the card in place), all languages on demand. Opened from the list, the Word Widget or the Lock Screen Card | `WordDetailView`, `ContentStore.categoryPage`, `DeepLink` (`alwaysonlingo://word/<id>`) |
| Search | The search field of the word list. Looks in the word, the translation and the transliteration, in every level of the track, ignoring case and accents. Words that start with the query come first | `WordSearch` |
| Favorites | Words the user starred, per concept, in the word card or by swiping right in the list. With Only favorites on, the list, the Word Widget and the Lock Screen Card rotate through them in every level; with none in the track, the level is used | `Favorites` (app), `SharedSettings.favorites`, `ContentStore.rotationCards` |
| Content sync | The app checks the CDN manifest when it opens and in background refresh, downloads a newer version, verifies it and stores it in the App Group. The widget only reads it. The bundled file is the fallback, and the newer of the two wins | `ContentSync`, `ContentCache`, `ContentUpdater`, `ContentManifest` |

Rules:
- All settings live in the app and are stored in the App Group (`group.com.mannukremer.AlwaysOnLingo`). The Word Widget and the Lock Screen Card only read them. No settings inside the widget.
- Every surface asks `ContentStore.card(at:in:rotation:)`. With the same track and interval, the same moment always means the same word.
- The Word Widget rotates by itself. The Lock Screen Card shows the same word whenever it is refreshed, but without a push server it can only be refreshed when the app runs (foreground, or background refresh granted by iOS). Between refreshes it may lag behind the widget. This is a platform limit, not a bug.

---

## Data Model

Ready to grow, minimal in use.

- Language: identified by a language code (`he`, `en`, `ru`, `it`). Holds display name, text direction (Hebrew is RTL), and speech locale for future audio.
- Concept: stable id, a rank (frequency order), a level (1 basic, 2 intermediate, 3 advanced), optional category, and a map from language code to form.
- Form: the text in that language. Optional fields reserved for later: transliteration keyed by helper language (Russian for a Hebrew speaker vs an English speaker), gender or article (Italian, Russian), example sentence.
- Track: target language code plus helper language code.
- Exposure record: keyed by concept id AND target language, since knowing a word in Russian says nothing about Italian. Holds seen count and last seen date.

Source of truth is Supabase (Postgres). The content pipeline (`content-pipeline/`, Node and TypeScript) publishes approved content as an immutable `concepts/v<N>.json` plus a small `manifest.json` to a public Storage bucket served through the CDN. The app downloads newer versions itself (Content sync). A copy is bundled in the shared package as the offline fallback and refreshed by `npm run release`. The app holds no keys; the bucket is public for reading.

---

## Milestone 1: Lock Screen Words

### Content
- 100 concepts, chosen from the most frequent everyday words.
- Languages: Hebrew, English, Russian, Italian. Every concept has all four forms.
- Prefer words that translate cleanly across all four languages. Skip function words that do not map one to one (articles, particles, "the", "of"). Content words, common verbs, numbers, greetings and question words are good candidates.
- Translations must be checked. A wrong translation shown 50 times a day is worse than no app.

### iPhone app
- A simple list of the 100 words, to browse.
- Settings: Learn, Translate to, Level and Change every, shared with the widget. Each level shows only its own words. Switching Learn brings back the level last used for that language. A switch for the Lock Screen Card.
- Word detail for every word: pronunciation with the built in iOS voices (offline), related words from the same category, and an optional view of the word in all languages. Tapping the Word Widget or the Lock Screen Card opens it.

### Lock Screen Card (Live Activity)
- The only way to get a full width, white, colored card on the Lock Screen. Regular Lock Screen widgets are always rendered by the system in one translucent color and at most half width.
- No push server, so the card does not rotate on its own: it shows the current clock slot word and refreshes when the app comes to the foreground. iOS removes it after several hours.
- Shares its design (WordCardView) with the home screen widgets.

### Lock Screen widget
- Accessory rectangular: language label, target word, translation. Accessory inline and circular as smaller variants.
- Home screen small and medium use the designed white card, rotating like the Lock Screen widget.
- Words rotate on a pre-built timeline (WidgetKit refresh budgets are limited, so schedule entries ahead, e.g. a new word every 15 to 30 minutes).
- Reads the track and interval from the App Group, set in the app. The app reloads the widget timelines when they change.

### Word rotation
- Clock based, exactly like GeorgianReader: time is divided into fixed slots on the epoch clock, and each slot maps to a concept in rank order. A pure function from date to concept, no stored state.
- No per word exposure tracking in Milestone 1. It would need storage shared between app and widget.

### Explicitly out of Milestone 1
- Apple Watch, Mac, notifications
- Spaced repetition (FSRS)
- Quizzes and active recall
- Multiple simultaneous tracks
- Script decoding lessons (Cyrillic, Hebrew alphabet)
- User added words, AI generated content
- CloudKit, any backend, accounts

## After Milestone 1, if the experiment works

Candidates, not commitments, roughly in order: audio per word, Watch complication, active recall (show translation first), FSRS, more words and categories, script decoding module for non Latin target languages, Mac menu bar, CloudKit sync.

---

## Design Principles

1. Always on, never demanding. The product is present all day and asks for nothing.
2. One glance, one word. Anything on the Lock Screen must be understood in under two seconds.
3. Correctness over quantity. Fewer words, all verified.
4. Generic in the model, specific in the product. The code knows about many languages; the user sees one track.
5. Decide late. When a question is not answered by real usage yet, leave it open and write it down here.

---

## Technical Stack

- SwiftUI, WidgetKit, iOS 26.5, Xcode 26.
- Shared local Swift package for models, content and exposure logic, consumed by the app and the widget extension (same pattern as GeorgianCore).
- App Group `group.com.mannukremer.AlwaysOnLingo` shared by the app and the widget extension.
- Bundle id prefix: `com.mannukremer.AlwaysOnLingo`.
- No third party dependencies unless clearly justified.
- GitHub Actions: `LingoCore tests` (swift test on macOS, only when LingoCore changes), `Content check` (type check and offline validation of every batch file), `Publish content` (on new batch files in main, or by hand with Run workflow: add, then publish; skips when nothing changed). The Supabase secret key lives only in GitHub Secrets as `SUPABASE_SECRET_KEY` and in the local, ignored `content-pipeline/.env`.
- Code comments in English only.

## Open Questions

- What is the long term goal? Personal tool, App Store product, something else.
- Which 100 concepts exactly, and who verifies Russian and Italian.
- How often should the word change on the Lock Screen to feel alive but not noisy.
- Should the widget ever show the helper language first (reverse direction)?
