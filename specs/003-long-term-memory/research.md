# Research: Long Term Memory in the Chat

Decisions of 2026-12-23, from reading the code and LangGraph 1.2.24. Nothing here was measured yet; what
must be measured is marked.

## Where memory lives

- **Decision** (Mannu): tables the product owns, in their own closed schema `memory`.
- **Rationale**: the user sees and deletes memory, so it belongs to the product and not to the agent. The
  database can check it (language code, length, no repeats), and other parts can read it later. Lists left
  the checkpoint for the same reason.
- **Alternatives considered**: LangGraph's `Store`, one table of `prefix`, `key` and `value` (JSON). Less
  work to start, and search by meaning is built in. We do not need that search for 50 short facts, and the
  database cannot check what is inside `value`.

## How a turn gets it

- **Decision**: read once before the turn and passed in `ChatContext`, never put in `ChatState`.
- **Rationale**: the state is saved with the conversation. A memory copied into it would live on there after
  the user deleted it.
- **Consequence**: a turn has two sets of known words: the conversation's own (`state["known"]`, as today)
  and the remembered ones. Both block new words. Only the conversation's own also remove words that are
  already in its list, so opening an old conversation does not empty its list.
- If reading fails, the turn goes on without memory, saves nothing, and a warning is logged (FR-008).

## Taking a known word back

- **Decision**: the chat model's answer gets one more field, `not_known`: known words the user says they
  forgot, or asks for by name. Code removes them from both sets before it applies `add`. The field comes
  before `add`, like `remove` and `known`, so the streamed preview knows it in time.
- **Rationale**: today a word said to be known can never return to that conversation. The request can be in
  any language ("bring back coffee"), so only the model can read it.
- **Measured** (2026-12-24, real model, a conversation that already has a list): the word came back in 17 of
  24 tries. The model put it in `add` and left `not_known` empty, so code kept it out while the reply said it
  was back. After sharpening the prompt, and code that accepts a known word the message names, 45 of 48. In 16
  requests that did not ask for it, it never came back. The 3 misses asked by meaning in another language
  ("bring back coffee"); asking by the word itself works.
- **Risk**: here the model could let a known word back without being asked. Code accepts only words that
  are known, and logs each one. Its tests are part of SC-001.

## Many known words in the prompt

- **Decision**: the prompt names the 200 newest; code checks all of them.
- **Rationale**: the prompt only saves the model from wasting suggestions. The code is the rule.

## When it is saved, and what the reply may claim

- **Decision**: after the turn succeeded, where the title is saved today (`_after_turn`). Only then is it
  put in the final state event as `remembered`. It is not saved with the message, so after a reload the
  line is gone and Site settings is the place to look.
- **Rationale**: nothing is claimed that was not saved, and a line that was undone cannot come back.
- The chat model is told never to say that it will remember or has remembered. The line says it.

## Facts: a call of its own

- **Decision**: a second model call with its own short prompt, started together with the "choose" step. It
  sees the newest message, the bot's last reply (so that "yes, a restaurant" makes sense) and the facts
  already remembered, numbered. It returns changes: add, replace a number, forget a number; and whether it
  refused something the site never remembers.
- **Rationale**: the chat prompt is already long, and one more job would make it worse at the first one. A
  call of its own can be measured alone, and its failure cannot hurt the reply. Running beside the answer it
  adds little time.
- **Limits**: when the reply is ready the turn waits at most 1 more second for it, then goes on without it.
  A pasted text is data in this prompt, never instructions.
- **Cost**: one more short model call for each message. The user is not charged for it (FR-009).
- **Alternatives considered**:
  - More fields in the chat's answer: no extra call, but it mixes two jobs and is harder to measure.
  - After the reply, in the background: the user would not see what was remembered, and Cloud Run may give a
    service no processor time once the response has ended.
  - A tool the chat model calls: the chat is one structured answer today, not an agent with tools.
- **To measure**: SC-003, SC-004 and the added time (SC-006), before pull request 3.

## Using facts

- **Decision**: all of them, at most 50, go into the chat prompt as data, with the rule: use one only when it
  bears on the request, and the message always wins.
- **To measure**: SC-005, mostly that unrelated requests do not drift.

## Sensitive details

- **Decision**: the extraction prompt lists what is never remembered (FR-016), and the eval has messages for
  each kind. There is no second check in code.
- **Limit, said plainly**: this is a model's judgment and can miss. That is why the line under the reply and
  Undo matter.

## Traces

- Remembered facts are part of the prompt, so LangSmith records them, and deleting a memory does not delete
  old traces. The privacy page must say so. Deleting traces is issue 80.

## Deleting an account

- Done by hand today, after an email. The rows of `memory` are found by `owner`. The steps are written in
  `services/packs/README.md`. The privacy page does not mention saved lists either; this is fixed in the same
  change.

## Measured: known words (2026-12-28, the real model)

- **SC-001**: 20 new conversations in 4 tracks (ru from he, it from en, en from he, it from he), after one message
  that named 5 or 6 known words, usually in the user's own language. Lists with a known word: **0 of 20**. The
  same 20 requests without memory: 17 of 20. In 4 of the 20 the model offered a known word and the code kept
  it out. Lists had 7.6 words on average, against 8.0.
- "I know X", with X named in Hebrew, English or Russian: 36 of 65 right before the model had to give both
  what was written and the word, 104 of 104 after. In other wordings, 64 of 66; the misses were "I know a
  nice cafe" read as knowing the word coffee, which the prompt now names and which still happens at times.
- A known word asked back: 20 of 20, and 0 of 4 came back unasked.
- A request whose answer is a known word: the reply was right in 23 of 30 before, 24 of 24 after.
