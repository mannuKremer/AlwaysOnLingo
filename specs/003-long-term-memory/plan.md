# Implementation Plan: Long Term Memory in the Chat

**Branch**: `claude/long-term-memory` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

The packs service keeps what it knows about a user in tables the product owns, in a schema named
`memory`. Before a turn it reads them and hands them to the chat graph as run context, not as state.
After a turn that succeeded it saves what is new. Stage 1 is known words, which the chat model already
reports today and code enforces. Stage 2 is facts: a second, small model call that runs beside the answer
reads only the newest message and says what to remember. The site shows what was remembered under the
reply, and everything in Site settings.

## Technical Context

**Language/Version**: Python 3.12 (service), TypeScript with Angular 21 (site), SQL (migrations)

**Primary Dependencies**: FastAPI, Pydantic, LangGraph, psycopg 3, all in use. Nothing new.

**Storage**: Supabase Postgres, new schema `memory`, reached through the chat's pool as `packs_chat`

**Testing**: pgTAP; pytest with fakes and against the local Postgres; Vitest; Playwright with fixtures; a
small eval with the real model

**Target Platform**: Cloud Run; current browsers, computer and phone

**Project Type**: service (`services/packs/`) and web application (`web/`)

**Performance Goals**: at most 0.3 seconds more to the first word (SC-006)

**Constraints**: at most 3 database connections per instance, 2 instances; 50 facts a user

**Scale/Scope**: invited users, 50 requests a day each

## Constitution Check

| Principle | Answer |
|---|---|
| I. Correct before many | The model may remember something wrong. The reply shows it at once with Undo, and Site settings shows everything with Delete. Known words are enforced by code, not by the prompt |
| II. Never demanding | Nothing to confirm: one quiet line under a reply. Memory can be turned off |
| III. The service decides, guarded | Rules, limits and ownership are in the service; the site shows and deletes. The extra model call exists only inside a chat turn, which already has a user and a quota |
| IV. No language is special | A known word is stored with its target language code. Matching is the case folding used today, with no rule per language |
| V. Smallest thing | No embeddings, no editing, no iPhone. It answers: do lists feel more personal, or are known words enough (SC-007)? |
| VI. Learning before speed | Memory against state was taught on 2026-12-23. Three more ideas are taught before their code (see Order of Work) |

**Result**: passes, before the research and after the design. No exceptions.

## Project Structure

### Documentation (this feature)

```text
specs/003-long-term-memory/
├── spec.md
├── plan.md
├── research.md            # what was decided and why
├── data-model.md          # tables, and what travels in a turn
├── contracts/memory.md    # routes, and what a turn adds
├── quickstart.md          # how to check that it works
└── tasks.md               # comes next
```

### Source Code (repository root)

```text
supabase/
├── migrations/20261223120000_memory.sql          # stage 1: schema, settings, known_words
├── migrations/<time>_memory_facts.sql    # stage 2: facts
└── tests/memory_test.sql

services/packs/
├── learn/11_toy_store.py                 # done: memory of a user against memory of a conversation
├── learn/12_toy_extract_facts.py         # stage 2: the smallest extraction
├── src/packs/memory_store.py             # new: MemoryStore, in Postgres and in memory
├── src/packs/memory.py                   # new: what to load before a turn and save after it
├── src/packs/fact_extractor.py           # stage 2: the second model call
├── src/packs/routes/memory.py            # new: thin routes
├── src/packs/chat.py                     # reads memory from ChatContext, reports what is new
├── src/packs/conversations.py, models.py, config.py, deps.py, main.py   # small changes
├── evals/memory_eval.py                  # stage 2: the sample messages of SC-003 to SC-005
└── tests/test_memory*.py

web/src/app/
├── memory/memory-store.ts                # new: signals over the routes
├── memory/memory-panel.{ts,html}         # new: the Memory section of Site settings
├── chat/reply/remembered-line.{ts,html}  # new: "Remembered: ..." with Undo
└── chat/, settings/, core/packs-api.ts, privacy-page.html   # small changes
web/e2e/memory.spec.ts                    # new
```

**Structure Decision**: the existing structure, following lists: a store that knows only the database, a
module with the rules, and thin routes.

## Order of Work

Four pull requests, two for each stage, the service before the site. The service remembers nothing until
the setting `MEMORY_ENABLED` is on, and it is turned on only when the site that shows and deletes memory,
and the privacy page that describes it, are live (FR-010). It stays afterwards as a way to turn memory off
for everybody.

| Step | What is new, taught before the code | Result |
|---|---|---|
| 1 | Nothing new: a closed schema, like lists | Tables, with pgTAP |
| 2 | Memory in a graph: why it is run context and not state | A known word stays out of a new conversation; it can be taken back; tests |
| 3 | Nothing new | Routes to see, delete and switch off |
| | | **Pull request 1: known words, the service** |
| 4 | Nothing new | The Memory section, the line under a reply, the delete dialog, the privacy page, e2e, docs |
| | | **Pull request 2: known words, the site. Memory is turned on** |
| 5 | Extraction: a model that reads a message and returns changes to a memory, and why it is a call of its own. A toy example | The extractor alone, run by hand |
| 6 | An eval for a decision: remembered what it should, and nothing it should not | Sample messages, measured; the prompt is fixed until SC-003 and SC-004 hold |
| 7 | Two model calls at once inside a turn | Facts are saved and used; SC-005 and SC-006 measured |
| | | **Pull request 3: facts, the service** |
| 8 | Nothing new | Facts in the Memory section and under a reply, the privacy page, e2e, docs |
| | | **Pull request 4: facts, the site** |

There is a stop after every step. In pull request 3 facts have a setting of their own, `FACTS_ENABLED`,
because `MEMORY_ENABLED` is already on by then. Each migration is applied right after its merge and before
the service that needs it is used: migration, service, site.
