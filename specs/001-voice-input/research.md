# Research: Voice Input in the Chat

Measured on 2026-12-22 with 11 sentences Mannu recorded (Hebrew, English, Italian, Russian, mostly mixed).
One speaker, compared by eye with the sentences that were suggested to him: a direction, not a benchmark.

## Which model

- **Decision**: `openai/gpt-transcribe` through OpenRouter, named in the setting `TRANSCRIPTION_MODEL`.
- **Rationale**: about 0.7 seconds, good Hebrew, and part of the foreign words in their own alphabet. About
  0.04 cents for a sentence and about 1 cent for 2 minutes.
- **Alternatives considered**:
  - ElevenLabs Scribe v3: as fast and a little cheaper, foreign words mostly in Hebrew letters. The second
    choice.
  - Gemini 3.8 Flash as a chat model with instructions: the best at foreign words, but 5 seconds (up to
    13), and it added words nobody said.
  - Whisper Large V3 Turbo: the cheapest, and wrong on most mixed sentences.
  - GPT-4o Transcribe, GPT-4o Mini Transcribe, Gemini 3.5 Transcribe, Chirp 3: whole sentences in a wrong
    language or with parts missing.
  - The browser's own recognition: not in Firefox, and one language at a time.

## The hint

- **Decision** (changed 2026-12-22): send only a `prompt`, with the names of the language being learned, the
  helper language and the interface language, each named once: "A person who learns Italian asks for words.
  They speak Hebrew or English and mix in Italian words." Do not send `language`.
- **Rationale**: without a hint, short mixed sentences came back in the wrong language altogether. With it
  none did, and a sentence wholly in English or Russian still came back in its own language. A hint with
  only the user's two languages worked as well as one that named all four.
- **Why not `language`**: it names one language, and we do not know which one is spoken. The first decision
  sent the interface language, which is wrong for a site in English and a speaker of Hebrew. Seven
  recordings, once each, with the prompt above: with `en` one Hebrew sentence came back partly in Italian;
  with `he` and without `language` none did, and without it that sentence was the most exact. Four were the
  same in all three, and one was wrong in all three.
- **Checked through the service** (2026-12-22, site in English, helper Hebrew, all 11 twice): by eye 9 of
  the 11 needed no more than two words corrected in the first run and 8 in the second. So SC-002 (9 of 11)
  is on the edge, not safely met. Wrong both times: Hebrew with "meeting" and "the team", and Russian with
  two Italian words. Wrong the second time: the sentence of four languages, where "stazione" came back
  translated. Its "вокзал" was lost in 3 of 4 tries, with Italian or Russian as the language learned.
- **Not checked**: a speaker of a language that is in none of the settings.
- **Alternatives considered**: no hint (fails); `language` from the helper language (close, but still a
  guess); a language picker (one more thing to ask the user).

## Silence

- **Decision**: an empty text means that nothing was heard: the request is given back to the quota.
- **Rationale**: 4 seconds of silence and 4 seconds of faint noise both returned an empty text, with and
  without the hint. The hint did not leak into the answer.

## What the browser records

- **Decision**: take the first type the browser supports of WebM with Opus, MP4, Ogg with Opus, at 32 kbit/s.
  No conversion anywhere.
- **Rationale**: a real WebM recording from Chromium was sent as it is and understood in 0.8 to 1.0 seconds.
  7 seconds were 27 KB, so 2 minutes are about half a megabyte. The 4 MB limit leaves room for a browser
  that ignores the bitrate.
- **Still to check**: Safari (MP4) and Firefox, on real devices, in step 5.

## How the recording travels

- **Decision**: `multipart/form-data`, a file and a few fields, from the site to the service. From the
  service to OpenRouter also as a file.
- **Rationale**: the standard way to send a file, a third smaller than base64 in JSON, and the iPhone can
  send the same request later.
- **Alternatives considered**: base64 in JSON (as in the toy: simple but larger); the bytes as the whole
  body (no place for the settings).

## What is kept

- **Decision**: no trace of the recording or its text at this step. The log has the model, the size, how
  long it took and how it ended.
- **Rationale**: FR-008. A dictated message that is sent is traced by the chat like any other (issue 65).
