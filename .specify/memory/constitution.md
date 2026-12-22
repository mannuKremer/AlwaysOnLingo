# AlwaysOnLingo Constitution

The rules of this project live in `AGENTS.md`. This file does not repeat them: it names the few
that every spec and every plan MUST be checked against, each with the question to ask.

## Core Principles

### I. Correct Before Many

A wrong word shown fifty times a day is worse than no word. Content that was not verified MUST be
marked, and a feature MUST say what happens when the AI is wrong.

**Check**: what does the user see when the model makes a mistake, and how do they fix it?

### II. Always On, Never Demanding

The product is present and asks for nothing: no streaks, no obligation. A feature MUST NOT act for
the user without their say, and anything on the Lock Screen MUST be understood in one glance.

**Check**: does this ask for attention, or do something the user did not ask for?

### III. The Service Decides, and It Is Guarded

Whatever decides is written once, in the service. Clients hold no secrets and only display. Every AI
endpoint MUST require a signed in user and count against a per user quota.

**Check**: is there a secret or a business rule in a client? Is there an AI call without a quota?

### IV. No Language Is Special

No code may know about a specific language or assume a fixed pair. Languages, their locales and their
names come from the catalog and from the user's settings.

**Check**: would this work, unchanged, for a language that is added tomorrow?

### V. The Smallest Thing That Answers the Question

Build the smallest thing that answers the next question, and keep the data model ready to grow. What
real usage has not answered yet stays open and is written down in `docs/product.md`.

**Check**: which question does this answer, and what can be left out and still answer it?

### VI. Learning Before Speed

The product is also how Mannu learns AI engineering. A technique that appears for the first time MUST
be taught before its product code, in small steps with a stop after each.

**Check**: what is new here, and which step of the plan teaches it?

## Sources of the Rules

| Question | Where the answer is |
|---|---|
| Rules, commands, how we work | `AGENTS.md` |
| What the product is and what exists | `docs/product.md` |
| What a thing is called | `docs/naming.md` |
| Services, data model, stack | `docs/architecture.md` |
| Why something is the way it is | `docs/decisions/` |

## Workflow

- A feature goes through specify, plan, tasks and implement. Mannu reads and approves each result
  before the next step starts. A small fix does not need a spec.
- The spec says what and why, without technology. The plan says how.
- A plan MUST answer the six checks above. A principle it cannot meet is written in the plan with the
  reason, and Mannu decides.
- When a feature ends, its decisions move to `docs/decisions/`, as `AGENTS.md` asks. The spec records
  what was agreed, the docs describe what is true now.

## Governance

- When this file and `AGENTS.md` disagree, `AGENTS.md` wins and this file is corrected.
- A change to this file is made in a pull request that Mannu merges.
- Versions: MAJOR when a principle is removed or changes its meaning, MINOR when one is added, PATCH
  for wording.

**Version**: 1.0.0 | **Ratified**: 2026-12-22 | **Last Amended**: 2026-12-22
