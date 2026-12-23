# Tasks: Voice Input in the Chat

**Input**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/transcriptions.md](./contracts/transcriptions.md)

**Format**: `[ID] [P?] [Story] Description`. `[P]`: may be done at the same time as its neighbors.
`[US1]` say it instead of typing, `[US2]` mix languages, `[US3]` know what went wrong.

The phases are the five steps of the plan, not one phase per story, because each step teaches one thing.
Tests are written with the code they check. **Stop** means: Mannu reads, asks, and says to go on.

## Phase 1: Send a File (step 1)

**Goal**: the service receives a recording and answers with a fixed text.

- [x] T001 Teach: how a file travels over HTTP, multipart next to base64 in JSON, with a tiny example that
  prints a raw request, `services/packs/learn/08_toy_multipart.py`
- [x] T002 Add `python-multipart` to `services/packs/pyproject.toml` and `uv.lock`
- [x] T003 [US1] Add `TranscriptionResponse` (`data-model.md`, Transcription response.`text`) to
  `services/packs/src/packs/models.py`
- [x] T004 [US1] Add the `Transcriber` protocol to `services/packs/src/packs/transcribe.py`, and a route
  that receives the form and answers with a fixed text, `routes/transcriptions.py`, included in `main.py`
- [x] T005 [US1] Check the form in `routes/transcriptions.py`: 413, 415 and 422 as in the contract
  (`data-model.md`, Transcription request.`audio`, `locale`, `target`, `helper`), with tests in
  `services/packs/tests/test_transcribe.py`

**Check**: `curl` sends one recording and gets the fixed text; a text file is refused.

**Stop.**

## Phase 2: Real Text (step 2)

**Goal**: the route returns what was said, guarded and counted.

- [x] T006 Teach: what `language` and `prompt` change in a speech model, on one mixed recording with and
  without them, by adding a hint to `services/packs/learn/07_toy_transcribe.py`
- [x] T007 [P] Add `transcription_model` and `transcription_timeout_seconds` to
  `services/packs/src/packs/config.py`, `.env.example`, `README.md` and `.github/workflows/packs.yml`
- [x] T008 [US2] Write the hint in `transcribe.py`: a `prompt` that names the languages of `target`,
  `helper` and `locale` from the catalog, each once, and no `language` (`research.md`, The hint). Tests for
  several settings, for `locale` equal to `helper`, to `target` or missing from the catalog, and for a
  language that does not exist today. Then run the 11 recordings with it, the Russian ones included
- [x] T009 [US1] Call OpenRouter in `transcribe.py`, within the time limit, and build it once in `deps.py`
- [x] T010 [US3] Name its failures (busy, timeout, failed) as `ModelUnavailable`; extend `errors.py` to
  read the status of an httpx error, with tests. OpenRouter also answers 402 when many requests run at
  once (`in_flight_budget_exhausted`): that is busy, while a real lack of credit is failed
- [x] T011 [US1] In the route: check the caller, charge the quota, and give it back on a failure and on an
  empty text, with tests for each
- [x] T012 [US1] Log the model, size, time and result, never the recording or its text, with a test
- [x] T013 [US2] Send the 11 recordings and silence to the running service, and write the result of SC-002
  in `research.md`
- [x] T014 Docs of the service: `services/packs/README.md`, `docs/architecture.md`,
  `docs/decisions/web-app.md`

**Check**: the service part of [quickstart.md](./quickstart.md).

**Stop. Pull request 1: the service.** Mannu merges it, and it is online before the site needs it.

## Phase 3: Record in the Browser (step 3)

**Goal**: a toy page that records and plays back, then the real recorder.

- [x] T015 Teach: permission, `MediaStream`, `MediaRecorder` and chunks, on a toy page that records and
  plays back, `web/src/app/learn/recorder-toy-page.{ts,html}`, routed in development only, like the AG-UI
  toy page
- [x] T016 [US1] Write `VoiceRecorder` in `web/src/app/core/voice-recorder.ts`: start, stop, drop, the
  first audio type the browser supports, and always letting go of the microphone
- [x] T017 [US3] In `VoiceRecorder`: say when the browser cannot record, when the user refused, and when
  the microphone was lost
- [x] T018 [US1] Test it with a fake recorder, `web/src/app/core/voice-recorder.spec.ts`

**Check**: the browser's microphone sign goes off after every stop, and after leaving the page.

**Stop.**

## Phase 4: The Button (step 4)

**Goal**: dictation works in Create.

- [x] T019 Teach: a state machine with signals, and why not four booleans, on the states in
  `data-model.md`
- [x] T020 Generate the API types (`npm run api:types`) and add `transcribe` to
  `web/src/app/core/packs-api.ts`
- [x] T021 [US1] Write `Dictation` in `web/src/app/chat/dictation/dictation.ts`: the states of `data-model.md`, the
  2 minutes with a countdown, and Recording.`seconds` too short is never sent
- [x] T022 [US1] Test every arrow between the states with a fake clock,
  `web/src/app/chat/dictation/dictation.spec.ts`
- [x] T023 [US1] Write the button, `web/src/app/chat/dictation/dictate-button.{ts,html}`: keyboard, screen reader,
  a still sign with reduced motion, hidden where the browser cannot record
- [x] T024 [US1] Put it next to Send in `chat-page.{ts,html}`: the text is added after what is there, also
  after what was typed meanwhile, and leaving the conversation drops the recording
- [x] T025 [US2] Send the interface language and the learning settings, and in an open conversation its
  own languages
- [x] T026 [US3] Show the four problems below the message box, with the time the quota renews
- [x] T027 [US3] Translate every new text in `web/public/i18n/` and `web/src/locale/messages.json`

**Check**: Mannu dictates a real message and sends it.

**Stop.**

## Phase 5: Finish (step 5)

- [x] T028 [P] Say on the privacy page, in every language, that a recording is sent to a speech model
  through OpenRouter and is not kept by us, `web/src/app/privacy-page.html`
- [x] T029 [P] End to end tests with a fake recorder, `web/e2e/dictate.spec.ts`: dictate and send, add to
  existing text, refused, nothing heard, no button; nothing is sent without Send and no typed
  character is lost (SC-003)
- [x] T030 [P] Docs: `docs/product.md`, `docs/naming.md`, `docs/decisions/web-app.md`
- [ ] T031 Check Chrome, Safari, Edge and Firefox on the computer, and time ten recordings (SC-001)
  Not done before the release: only Chrome was tried by hand. Safari, Edge and Firefox are unchecked, and ten
  recordings were not timed

**Stop. Pull request 2: the site.**

- [ ] T032 After it is online: a phone (SC-004), and no recording in the logs or in LangSmith (SC-005)
- [ ] T033 Two weeks later: ask whether Mannu speaks or types (SC-006), and write the answer in
  `docs/product.md`

## Dependencies

- Phases go in order: 1, 2, pull request 1, 3, 4, 5, pull request 2.
- Phase 3 does not need the service, so it can start while pull request 1 waits.
- T008 before T009. T016 before T017 and T018. T021 before T022 to T026.
- In parallel: T007 with T008; T028, T029 and T030.

## Smallest Useful Version

US1 and US2 together: the hint is what makes a mixed sentence arrive at all. US3 comes with them before
anything is online, because a silent failure looks like a broken site.

## Where Each Requirement Is Done

| Requirement | Tasks |
|---|---|
| FR-001 the button | T023, T024 |
| FR-002 listens only between taps, and shows it | T016, T021, T023 |
| FR-003 added after the text, never sent | T024, T029 |
| FR-004 what was said, not translated | T008, T013 |
| FR-005 languages from the settings | T008, T025 |
| FR-006 2 minutes and a countdown | T021, T022 |
| FR-007 signed in, and the quota | T011 |
| FR-008 not kept | T012, T032 |
| FR-009 privacy page | T028 |
| FR-010 a message for each failure | T010, T017, T026, T027 |
| FR-011 no button where it cannot record | T017, T023, T029 |
| FR-012 keyboard, screen reader, reduced motion | T023 |
