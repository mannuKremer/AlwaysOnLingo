# Feature Specification: Voice Input in the Chat

**Feature Branch**: `claude/voice-input`

**Created**: 2026-12-22

**Status**: Approved by Mannu on 2026-12-22

**Input**: GitHub issue 59. "The user taps a microphone button, says a situation or a request, possibly
mixing languages, taps again to stop, and the words appear in the message box to be corrected and sent
as today. Nothing is sent by itself. The recording is not kept. Web only for now."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Say it instead of typing it (Priority: P1)

In Create, the user taps the microphone, says "tomorrow I have a job interview in Milan, I want words
that will help me", and taps again. A moment later the sentence is in the message box. The user reads
it, fixes a word if needed, and presses Send as today.

**Why this priority**: this is the whole feature. Describing a situation out loud is faster and more
natural than typing it, above all on a phone.

**Independent Test**: record one sentence in the interface language, see it in the message box, edit it
and send it.

**Acceptance Scenarios**:

1. **Given** an empty message box, **When** the user taps the microphone, speaks and taps again,
   **Then** what they said appears in the message box and nothing has been sent.
2. **Given** dictated text in the message box, **When** the user changes a word and presses Send,
   **Then** the changed text is sent.
3. **Given** the message box already holds text, **When** the user dictates, **Then** the new text is
   added after the existing text and nothing is lost.
4. **Given** a recording in progress, **When** the user looks at the button, **Then** it is clear that
   the site is listening, and how to stop.
5. **Given** the recording has stopped, **When** the text is not ready yet, **Then** the button shows
   that the site is working on it.

---

### User Story 2 - Mix languages in one sentence (Priority: P1)

The user asks in the language they understand about words in the language they learn: "how do I say
buongiorno, and what is the difference between ciao and arrivederci?". The whole sentence arrives, and
no part of it is dropped or translated.

**Why this priority**: in a product for learning words this is the normal sentence, not a rare one.

**Independent Test**: dictate sentences that mix the helper language with the language being learned
and compare the text with what was said.

**Acceptance Scenarios**:

1. **Given** the interface is in Hebrew and the user learns Italian, **When** they say a Hebrew sentence
   with Italian words, **Then** the Hebrew is written in Hebrew and the Italian words are recognizable,
   in either alphabet.
2. **Given** any interface language, helper language and language being learned, **When** the user
   dictates, **Then** all of them are expected in the speech, and none is assumed to be the spoken one.
3. **Given** the user speaks a whole sentence in a language other than the interface's, **When** they
   stop, **Then** the text is in the language they spoke, not a translation.

---

### User Story 3 - Know what went wrong (Priority: P2)

When dictation cannot work, the user is told why in their interface language and can always go on
typing.

**Why this priority**: a microphone fails for ordinary reasons, and a silent failure looks like a broken
site.

**Independent Test**: refuse the microphone permission, record silence, and use up the daily limit; each
gives its own message and the message box still works.

**Acceptance Scenarios**:

1. **Given** the browser asks for the microphone, **When** the user refuses, **Then** a short message
   says that the microphone is blocked and that they can allow it in the browser.
2. **Given** a recording with no speech, **When** it stops, **Then** a message says that nothing was
   heard, and the message box is unchanged.
3. **Given** the daily limit is reached, **When** the user dictates, **Then** the message says so and
   when it renews.
4. **Given** turning the speech into text fails or takes too long, **When** the user sees the message,
   **Then** they can record again at once.
5. **Given** a browser that cannot record, **When** the user opens Create, **Then** there is no
   microphone button.

### Edge Cases

- The user forgets to stop, or speaks for long: the recording ends by itself after 2 minutes, with a
  countdown in the last 10 seconds, and what was said until then is turned into text. Silence does not
  end it: someone looking for a word in a new language stops to think.
- The user taps twice by mistake and the recording is shorter than about half a second: treated as
  nothing heard, and not counted in the daily limit.
- The user leaves the page or opens another conversation while recording: the recording stops and is
  thrown away, and the browser stops listening.
- The user types while the text is on its way: what they typed stays, and the new text is added after it.
- The reply to an earlier message is still being written: the user may dictate the next one, as they may
  already type it.
- The microphone is taken away in the middle (unplugged, a phone call): what was recorded is turned into
  text, or the user is told that it failed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The message box in Create MUST have a microphone button next to Send. One tap starts, the
  next one stops.
- **FR-002**: The site MUST listen only between those two taps, and MUST show clearly when it listens and
  when it is working on the text.
- **FR-003**: The dictated text MUST be added after what is already in the message box, and MUST NOT be
  sent without the user pressing Send.
- **FR-004**: The text MUST be what the user said, in the languages they said it in: not translated,
  answered or shortened.
- **FR-005**: The languages expected in the speech MUST come from the user's settings: the interface
  language, the helper language and the language being learned. The product MUST NOT assume which of them
  is spoken: the site can be in English while the user speaks Hebrew and learns Italian.
- **FR-006**: A recording MUST end by itself after 2 minutes, and the last 10 seconds MUST be counted down
  on the screen.
- **FR-007**: Dictation MUST require a signed in user, and each recording turned into text MUST count as
  one request in the daily limit. One that failed or held no speech MUST NOT count.
- **FR-008**: The product MUST NOT keep the recording after it became text or failed.
- **FR-009**: The privacy page MUST say that a recording is sent out to be turned into text, to whom, and
  that the product does not keep it, before the feature is released.
- **FR-010**: Each failure (microphone blocked, nothing heard, daily limit, failed or too slow) MUST have
  its own short message in every interface language.
- **FR-011**: The button MUST NOT appear where the browser cannot record.
- **FR-012**: Everything MUST work with a keyboard and a screen reader, and the listening sign MUST be
  still for users who ask for reduced motion.

### Key Entities

- **Recording**: what the user said between two taps, at most 2 minutes. Exists only until it becomes
  text or fails.
- **Dictated text**: the words of one recording. From the moment it is in the message box it is ordinary
  text of the user's.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a recording of up to 15 seconds, the text appears within 3 seconds of the second tap in
  at least 9 of 10 tries on an ordinary connection.
- **SC-002**: Of the 11 recorded sample sentences, which mix four languages, at least 9 need no more than
  two words corrected.
- **SC-003**: Not one message is sent without a press on Send, and not one character the user typed is
  lost.
- **SC-004**: Dictation works in the current Chrome, Safari, Edge and Firefox, on a computer and on a
  phone.
- **SC-005**: No recording can be found in the product's storage or logs after it became text.
- **SC-006**: After two weeks of use Mannu can answer the question behind the feature: does he describe
  situations by voice, or go back to typing?

## Assumptions

- The user reads the text before sending it. The text will have mistakes, and correcting them is part of
  the design, not a failure of it.
- A message by voice costs two requests of the daily limit: one for the text and one for the reply.
- The user knows which language they speak: there is no language picker for dictation.
- Users are signed in and invited, as everywhere in Create.

**Out of scope**: the iPhone app; words that appear while the user is still speaking; a voice that
answers; stopping by itself on silence; other text boxes of the site, such as the look designer; keeping a failed recording to try it
again; judging the user's pronunciation.
