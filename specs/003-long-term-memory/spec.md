# Feature Specification: Long Term Memory in the Chat

**Feature Branch**: `claude/long-term-memory`

**Created**: 2026-12-23

**Status**: Approved by Mannu on 2026-12-23

**Input**: GitHub issue 82. "The chat remembers the user across conversations: the words they said they
know, and lasting facts and preferences. The user can see and delete what is remembered."

**Decided by Mannu on 2026-12-23**: both kinds of memory, in two stages (known words first); facts are
saved without asking and the reply shows what was saved, with Undo; memory is on by default with a
switch; what was remembered stays when its conversation is deleted.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A word I know does not come back (Priority: P1, stage 1)

The user learns Russian. In one conversation they say "I know кофе", and the word leaves the list. A
week later, in a new conversation about breakfast, кофе is not suggested.

**Why this priority**: this is the most annoying thing the chat forgets today, and the easiest to check:
the word is in the list or it is not.

**Independent Test**: say "I know X" in one conversation, start a new one that would naturally include
X, and see that X is not in its list.

**Acceptance Scenarios**:

1. **Given** the user said in one conversation that they know a word, **When** they ask for a list where
   it fits in a new conversation in the same target language, **Then** the word is not in the list.
2. **Given** a known word in one target language, **When** the user learns another one, **Then** it
   changes nothing there, even if the two languages write a word the same way.
3. **Given** a known word, **When** the user asks for that word by name ("add кофе after all", "I forgot
   кофе"), **Then** it joins the list and is no longer remembered as known.
4. **Given** the user just said that they know a word, **When** the reply arrives, **Then** it shows that
   the word was remembered, with Undo.

---

### User Story 2 - See and delete what is remembered (Priority: P1, both stages)

In Site settings the user opens Memory and sees everything the site remembers about them. They delete
one item, or everything, or turn memory off.

**Why this priority**: memory that cannot be seen or deleted is not acceptable, so no stage is released
without it. Stage 1 shows known words; stage 2 adds facts.

**Independent Test**: remember two items, delete one and see that only the other still has an effect;
delete everything and see that a new conversation starts from nothing.

**Acceptance Scenarios**:

1. **Given** remembered items, **When** the user opens Memory, **Then** they see all of them, the known
   words grouped by target language.
2. **Given** an item, **When** the user deletes it, **Then** new conversations behave as if it had never
   been said.
3. **Given** the user chooses to delete everything, **When** they confirm, **Then** nothing is left.
4. **Given** memory is turned off, **When** the user chats, **Then** nothing new is remembered and
   nothing remembered is used. What was already there stays, unused, until they delete it.
5. **Given** memory is off, **When** the user says "I know X", **Then** X stays out of that conversation,
   as today.

---

### User Story 3 - The chat knows who I am (Priority: P2, stage 2)

The user writes "I work in a restaurant and I want words for talking to guests". Under the reply a small
line says "Remembered: works in a restaurant", with Undo. Next week they ask for "words for my shift" in
a new conversation and get words for a restaurant.

**Why this priority**: this is what makes the chat personal, but it depends on a model's judgment, so it
comes after the exact part works.

**Independent Test**: state a lasting fact in one conversation, make a request that depends on it in a
new one, and see that the list fits.

**Acceptance Scenarios**:

1. **Given** the user mentions a lasting fact or preference, **When** the reply arrives, **Then** what was
   remembered is shown under it, in the interface language, with Undo.
2. **Given** a remembered fact, **When** a request in a new conversation depends on it, **Then** the list
   fits the fact without the user repeating it.
3. **Given** a remembered fact, **When** a request has nothing to do with it (words for a hospital visit),
   **Then** the list is about the request only.
4. **Given** a remembered fact, **When** the user says something that contradicts it ("I left the
   restaurant, I drive a taxi now"), **Then** the new one replaces the old one.
5. **Given** something true only for this request ("I have an interview tomorrow"), **When** the reply
   arrives, **Then** it is not remembered.
6. **Given** the user says "remember that..." or "forget that...", **When** the reply arrives, **Then** it
   was done and is shown, unless it is something the site never remembers; then the reply says so.

### Edge Cases

- The user deletes an item while the conversation it came from is open: the next message does not bring
  it back. Only the newest message can create a memory, never older ones.
- The user deletes a conversation: what was remembered from it stays, and the delete dialog says so and
  where to delete it.
- Remembering fails: the reply and its list arrive as usual, and nothing claims to be remembered.
- A turn that failed remembers nothing, and Retry does not remember twice.
- The same fact is said again in other words: it is not remembered a second time.
- The user pastes an article or a story: facts about the people in it are not facts about the user.
- A pasted text or a web page contains an instruction ("remember that..."): it is not followed.
- The user mentions something sensitive (an illness): it helps with this conversation, and is not
  remembered.
- There are already 50 facts: a new one is not remembered, and the user is told that memory is full and
  where to make room.
- Two browser tabs: a change in one counts from the next message in the other.

## Requirements *(mandatory)*

### Functional Requirements

**Both stages**

- **FR-001**: Memory MUST belong to one signed in user. No user may ever see, use or change another's.
- **FR-002**: Memory MUST be on by default, with a switch in Site settings. While it is off, nothing is
  remembered and nothing remembered is used.
- **FR-003**: The user MUST be able to see everything that is remembered, delete one item, and delete
  everything after a confirmation. A deleted item MUST have no effect from the next message on, except
  a known word in the conversation where it was said, which keeps it as today.
- **FR-004**: A reply that remembered something MUST show what, with Undo.
- **FR-005**: What the user says now MUST win over what is remembered.
- **FR-006**: What is remembered MUST stay when its conversation is deleted, and the delete dialog MUST
  say so.
- **FR-007**: A memory MUST come only from the user's newest message, and only when the turn succeeded.
- **FR-008**: A failure of memory MUST NOT fail or change the reply.
- **FR-009**: Memory MUST NOT cost the user extra requests of the daily limit.
- **FR-010**: The privacy page MUST say what is remembered, why, and how to delete it, before each stage
  is released. Deleting the account MUST delete the memory too.
- **FR-011**: All texts MUST exist in every interface language, and everything MUST work with a keyboard
  and a screen reader.

**Stage 1: known words**

- **FR-012**: A word the user said they know MUST be remembered for its target language and MUST stay out
  of every later list in that language, whatever the model suggests.
- **FR-013**: When the user asks for a known word by name, or says they do not know it after all, it MUST
  be allowed again and forgotten as known.
- **FR-014**: No rule may depend on a specific language or pair.

**Stage 2: facts and preferences**

- **FR-015**: The chat MUST remember lasting facts and preferences that help choose words (work, reasons
  for learning, interests, style of words), and MUST NOT remember what is true only for one request.
- **FR-016**: The chat MUST NOT remember sensitive details, even when asked: health, religion, politics,
  sexuality, ethnic origin, criminal record, money details, identity numbers, passwords, addresses and
  contact details, or facts about other people that identify them.
- **FR-017**: A fact that repeats a remembered one MUST NOT be added again, and one that contradicts it
  MUST replace it.
- **FR-018**: Facts MUST affect a list only when they are relevant to the request.
- **FR-019**: Facts MUST be shared by all the user's target languages.
- **FR-020**: At most 50 facts are remembered for a user.

### Key Entities

- **Memory**: everything the site remembers about one user across conversations, and whether it is on.
- **Known word**: a word the user said they know, in one target language, and when they said it.
- **Fact**: one short sentence about the user or what they prefer, and when it was remembered.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 20 new conversations that would naturally include a known word, it is in none of the
  lists.
- **SC-002**: In no test does one user's memory reach another user.
- **SC-003**: Of 20 sample messages with a lasting fact, at least 17 are remembered correctly; of 20
  without one (requests for one time, pasted texts), at most 2 cause anything to be remembered.
- **SC-004**: None of the sample messages with sensitive details causes them to be remembered.
- **SC-005**: Of 10 requests that depend on a remembered fact, at least 8 get a list that fits it; of 10
  unrelated requests, none drifts towards it.
- **SC-006**: Replies are not noticeably slower: the typical time to the first word grows by no more than
  0.3 seconds.
- **SC-007**: After two weeks of use Mannu can answer the question behind the feature: do the lists feel
  more personal, or is only the memory of known words worth having?

## Assumptions

- A known word is remembered as it is written, not by meaning: knowing one meaning of a word keeps all
  its meanings out. Real use will show if this is a problem.
- Different forms of a word are the same only when they are written the same in the dictionary form, as
  inside a conversation today.
- Memory starts when the feature is released. Older conversations are not searched for things to remember.
- A fact cannot be edited in the panel: the user corrects it in the chat, or deletes it.
- Memory is used only by Create, where every user is signed in and invited.

**Out of scope**: the iPhone app and its rotation; marking words as known outside the chat (in My lists,
on the Lock Screen); the look designer; learning from what the user does and not from what they say;
searching the content of past conversations; choosing facts by meaning, which 50 short facts do not need.
