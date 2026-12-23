# Tasks: Long Term Memory in the Chat

**Input**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/memory.md](./contracts/memory.md)

**Format**: `[ID] [P?] [Story] Description`. `[P]`: may be done at the same time as its neighbors.
`[US1]` a known word does not come back, `[US2]` see and delete, `[US3]` the chat knows who I am.

The phases are the steps of the plan, not one phase per story, because each step teaches one thing and
US2 is part of both stages. Tests are written with the code they check. **Stop** means: Mannu reads, asks,
and says to go on.

# Stage 1: Known Words

## Phase 1: Tables (step 1)

**Goal**: a closed place in the database for what is remembered.

- [x] T001 Teach: memory of a user against memory of a conversation, `services/packs/learn/11_toy_store.py`
- [x] T002 [US1] Write the migration `supabase/migrations/20261223120000_memory.sql`: the schema, closed like
  `lists`, with `memory.settings` (`data-model.md`, `memory.settings`.`owner`, `enabled`) and
  `memory.known_words` (`data-model.md`, `memory.known_words`.`owner`, `target`, `word`, `word_key`)
- [x] T003 [US1] Test it in `supabase/tests/memory_test.sql`: closed to `anon` and `authenticated`, open to
  `packs_chat`, every rule of the columns, no repeats

**Check**: `supabase test db` passes.

**Stop.**

## Phase 2: A Known Word Stays Out (step 2)

**Goal**: "I know кофе" counts in the next conversation too.

- [ ] T004 Teach: why memory is run context and not state, on the toy of T001
- [ ] T005 [US1] Write `MemoryStore` in `services/packs/src/packs/memory_store.py`, in Postgres and in memory:
  read and change the switch, list, add and delete known words, delete everything. Open it with the chat's
  pool in `conversations.py`
- [ ] T006 [P] [US1] Test both stores alike, two owners included, in
  `services/packs/tests/test_memory_postgres.py` and `tests/test_memory.py`
- [ ] T007 [US1] Add `MEMORY_ENABLED`, off by default, to `services/packs/src/packs/config.py`,
  `.env.example` and `README.md`
- [ ] T008 [US1] Read memory before a turn in `services/packs/src/packs/memory.py`, and pass it as
  `remembered_words` in `ChatContext`. Off, or failing to read: empty, and nothing is saved later
- [ ] T009 [US1] In `chat.py`: remembered words never join the list, in the streamed preview too, and do not
  remove words an old list already has. The prompt names the 200 newest
- [ ] T010 [US1] Add `not_known` to `ModelChatAnswer` in `models.py`, before `add`, with its rule in the
  prompt. Code accepts only words that are known, lets them back into the conversation and logs them
- [ ] T011 [US1] Save after a turn that succeeded, in `_after_turn` of `conversations.py`: add what the
  newest message said is known, delete `not_known`. A failure is logged and the reply is unchanged
- [ ] T012 [US1] Add `remembered` to `ChatRunState` (contract, What a chat turn adds), filled only with what
  was saved. Tell the model in the prompt never to say that it remembers
- [ ] T013 [US1] Tests in `tests/test_chat.py`, `test_chat_routes.py` and `test_memory.py`: a new
  conversation, another target language, another user, memory off, a failed and a stopped turn, a retry, a
  store that fails, a deleted word that does not return with the next message

**Check**: with the real model, "I know кофе" and then a new conversation about a cafe.

**Stop.**

## Phase 3: See and Delete, the Service (step 3)

**Goal**: the user's control over memory, as routes.

- [ ] T014 [US2] Write `services/packs/src/packs/routes/memory.py` as in the contract, included in `main.py`,
  with its models in `models.py`
- [ ] T015 [US2] Tests in `tests/test_memory_routes.py`: 401, 403, 404 for another user's word, the switch,
  delete one, delete everything, nothing counted in the quota
- [ ] T016 Docs of the service: `services/packs/README.md` (the setting, and how to delete one user's memory
  by hand), `docs/architecture.md`

**Check**: the service part of [quickstart.md](./quickstart.md).

**Stop. Pull request 1: known words, the service.** After the merge: the Migrations workflow with Apply,
right away. Memory stays off.

## Phase 4: The Site (step 4)

**Goal**: the user sees what is remembered, and memory goes live.

- [ ] T017 [US2] Generate the API types (`npm run api:types`) and add the memory routes to
  `web/src/app/core/packs-api.ts`
- [ ] T018 [US2] Write `MemoryStore` in `web/src/app/memory/memory-store.ts`, with tests: load when the panel
  opens, delete, delete everything, the switch, and going back when the service refuses
- [ ] T019 [US2] Write the Memory section, `web/src/app/memory/memory-panel.{ts,html}`, in Site settings for
  signed in users: the switch, the words grouped by language, Delete, Delete everything with a question,
  an empty text, a failure text
- [ ] T020 [US1] Write the line under a reply, `web/src/app/chat/reply/remembered-line.{ts,html}`:
  "Remembered: you know кофе", with Undo; and the words that are no longer remembered as known
- [ ] T021 [US2] Say in the delete question of `web/src/app/chat/history/conversation-list.html` that what was
  remembered stays, and where to delete it
- [ ] T022 [US2] Privacy page, `web/src/app/privacy-page.html`: what is remembered, why, how to delete it, and
  that traces are not deleted with it. Add saved lists, which are missing today
- [ ] T023 Translate every new text in `web/public/i18n/` and `web/src/locale/messages.json`
- [ ] T024 [P] End to end tests, `web/e2e/memory.spec.ts`: the line and Undo, the section, delete, delete
  everything, off, a phone, right to left, with a keyboard
- [ ] T025 [P] Docs: `docs/product.md`, `docs/naming.md`, `docs/decisions/web-app.md`
- [ ] T026 [US1] By hand, stage 1 of [quickstart.md](./quickstart.md), with the 20 conversations of SC-001;
  write the result in `research.md`

**Stop. Pull request 2: known words, the site.**

- [ ] T027 After the site is online: turn `MEMORY_ENABLED` on in `.github/workflows/packs.yml`, in a small
  pull request of its own, and check it on the live site

# Stage 2: Facts

## Phase 5: Extract (step 5)

**Goal**: from one message, what is worth remembering.

- [ ] T028 Teach: extraction, and changes to a memory instead of a new one each time, with
  `services/packs/learn/12_toy_extract_facts.py`
- [ ] T029 [US3] Write `services/packs/src/packs/fact_extractor.py`: the prompt, the answer (add, replace,
  forget, refused) and the checks in code: numbers that exist, length (`data-model.md`,
  `memory.facts`.`text`), no repeats
- [ ] T030 [US3] Test the checks with a fake model, `services/packs/tests/test_fact_extractor.py`

**Check**: Mannu runs it on messages of his own.

**Stop.**

## Phase 6: Measure (step 6)

**Goal**: know that it remembers what it should, and nothing it should not.

- [ ] T031 Teach: an eval for a decision, and its two kinds of mistakes (missed, and remembered wrongly)
- [ ] T032 [US3] Write the sample messages with Mannu, in every interface language: 20 with a lasting fact, 20
  without (one time requests, pasted texts, planted instructions), and one or more for each sensitive kind,
  in `services/packs/evals/`
- [ ] T033 [US3] Write `services/packs/evals/memory_eval.py`, run it, and improve the prompt until SC-003 and
  SC-004 hold. Write the numbers in `research.md`

**Stop.**

## Phase 7: Facts in a Turn (step 7)

**Goal**: a fact from one conversation helps in another.

- [ ] T034 [US3] Migration `supabase/migrations/<time>_memory_facts.sql` (`data-model.md`,
  `memory.facts`.`owner`, `text`), with tests in `supabase/tests/memory_test.sql`
- [ ] T035 [US3] Facts in `memory_store.py`: list, add, replace, delete, and the limit of 50 under a lock,
  with a test of two at once
- [ ] T036 Teach: two model calls at once in one turn, and what happens when one is slow, fails or is stopped
- [ ] T037 [US3] Run the extractor beside "choose" in `chat.py`, wait at most 1 second more, and never fail
  the turn. Its own setting, `FACTS_ENABLED`, off by default
- [ ] T038 [US3] Put the facts in the chat prompt as data, with the rule of when to use one
- [ ] T039 [US3] Save the changes after the turn; `facts` and `notice` in `remembered`; facts in `GET` and
  `DELETE` of `routes/memory.py`
- [ ] T040 [US3] Tests: every scenario of User Story 3, and the edge cases of the [spec](./spec.md)
- [ ] T041 [US3] Measure SC-005 with `evals/memory_eval.py` and SC-006 with 10 turns each way; write both in
  `research.md`
- [ ] T042 Docs of the service: `services/packs/README.md`, `docs/architecture.md`

**Stop. Pull request 3: facts, the service.** After the merge: the Migrations workflow with Apply, right
away. Facts stay off.

## Phase 8: Facts on the Site (step 8)

- [ ] T043 [US3] Facts in the line under a reply: remembered, replaced (old and new), forgotten, memory full,
  and not kept
- [ ] T044 [US2] Facts in the Memory section, with Delete
- [ ] T045 [US2] Privacy page: facts, and what is never remembered. Translations of every new text
- [ ] T046 [P] End to end tests for facts, `web/e2e/memory.spec.ts`
- [ ] T047 [P] Docs: `docs/product.md` (with SC-007 as an open question), `docs/naming.md`,
  `docs/decisions/web-app.md`
- [ ] T048 [US3] By hand, stage 2 of [quickstart.md](./quickstart.md)

**Stop. Pull request 4: facts, the site.**

- [ ] T049 After the site is online: turn `FACTS_ENABLED` on in `.github/workflows/packs.yml`, in a small pull
  request of its own, and check it on the live site
- [ ] T050 Two weeks later: ask whether the lists feel more personal (SC-007), and write the answer in
  `docs/product.md`

## Dependencies

- Phases go in order. Stage 2 starts only after T027: known words must be useful and live first.
- T002 before T005. T005 before T008. T008 to T010 before T011. T011 before T012.
- Phases 5 and 6 need no table, so they can be tried before T034.
- In parallel: T006 with T007; T024 with T025; T046 with T047.

## Smallest Useful Version

Stage 1, whole: US1 with the known words part of US2. It is worth having even if stage 2 is never built.

## Where Each Requirement Is Done

| Requirement | Tasks |
|---|---|
| FR-001 one user's own | T003, T006, T013, T015 |
| FR-002 on by default, with a switch | T005, T008, T014, T019 |
| FR-003 see and delete | T013, T014, T019, T039, T044 |
| FR-004 the reply shows it, with Undo | T012, T020, T043 |
| FR-005 what the user says now wins | T010, T038 |
| FR-006 stays when the conversation is deleted | T002, T021 |
| FR-007 only the newest message, only a turn that succeeded | T011, T013, T029 |
| FR-008 never fails the reply | T008, T011, T037 |
| FR-009 no extra quota | T015, T037 |
| FR-010 privacy page first, account deletion | T016, T022, T027, T045, T049 |
| FR-011 every language, keyboard, screen reader | T019, T020, T023, T024, T045 |
| FR-012 a known word stays out | T009, T013, T026 |
| FR-013 taken back by name | T010, T011 |
| FR-014 no language is special | T009, T013 |
| FR-015 lasting facts only | T029, T033 |
| FR-016 nothing sensitive | T029, T033 |
| FR-017 no repeats, a contradiction replaces | T029, T040 |
| FR-018 only when relevant | T038, T041 |
| FR-019 shared by all target languages | T034, T040 |
| FR-020 at most 50 | T035 |
