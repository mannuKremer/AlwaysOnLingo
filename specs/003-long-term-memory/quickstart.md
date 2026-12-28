# Quickstart: Checking Long Term Memory

## Before

`supabase start`, the settings of `services/packs/README.md` for the local Supabase, and
`MEMORY_ENABLED=true` (stage 2: also `FACTS_ENABLED=true`) in `services/packs/.env`.

## Automatic

1. `supabase test db`
2. `cd services/packs && uv run ruff check . && uv run ruff format --check . && uv run pytest -q`
3. `cd web && npm test`, `npm run lint`, `npm run format:check`, `npm run i18n:check`, `npm run e2e`
4. Stage 2: `cd services/packs && uv run python -m evals.memory_eval` (SC-003, SC-004, SC-005; it calls the
   real model)

## By hand, stage 1

1. Learn Russian, ask for words for a cafe, say "I know кофе". The line under the reply says it was
   remembered.
2. New chat, the same request: no кофе. Repeat with other words up to 20 conversations (SC-001).
3. The same in another target language: nothing is blocked.
4. "Add кофе after all": it joins the list and is gone from Site settings.
5. Undo, delete one, delete everything, and turn memory off: each as in the
   [table](./data-model.md#what-each-action-does).
6. Delete the first conversation: the dialog says that memory stays, and it does.
7. Sign in as a second user: Memory is empty (SC-002).

## By hand, stage 2

1. The scenarios of User Story 3 in the [spec](./spec.md), in at least two interface languages.
2. Stop the model of the extractor (a wrong model name): replies still arrive, and nothing is remembered.
3. Compare the time to the first word with memory on and off, 10 turns each (SC-006).

## After it is online

Two weeks later: do the lists feel more personal, or are known words enough (SC-007)?
