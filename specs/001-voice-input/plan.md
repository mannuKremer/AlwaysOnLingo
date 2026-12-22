# Implementation Plan: Voice Input in the Chat

**Branch**: `claude/voice-input` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

The site records between two taps with the browser's `MediaRecorder` and sends the recording to a new
route of the packs service. The service asks a speech model through OpenRouter for the text, with a hint
that names the user's languages (learned, helper, interface), and returns it. The site adds the text to the message box. The user
corrects it and presses Send as today; the chat itself does not change.

## Technical Context

**Language/Version**: Python 3.12 (service), TypeScript with Angular 21 (site)

**Primary Dependencies**: FastAPI, Pydantic, httpx (all in use). New: `python-multipart`, which FastAPI
needs to receive a file. Nothing new on the site.

**Storage**: none. The recording lives in memory, or in a temporary file that is deleted when the request
ends, and is never saved.

**Testing**: pytest with a fake transcriber; vitest for the site's logic; Playwright with a fake recorder

**Target Platform**: Cloud Run; current Chrome, Safari, Edge and Firefox, computer and phone

**Project Type**: web application (`web/`) and service (`services/packs/`)

**Performance Goals**: text within 3 seconds for a recording of up to 15 seconds (measured: 0.8 to 2.7)

**Constraints**: 2 minutes and 4 MB for a recording; 20 seconds for the model's answer (measured: about 6
to 8 seconds for a full 2 minutes)

**Scale/Scope**: invited users, 50 requests a day each

## Constitution Check

| Principle | Answer |
|---|---|
| I. Correct before many | The model will be wrong sometimes. The text goes to the message box, never straight to the chat, and is ordinary text the user can fix |
| II. Never demanding | The site listens only between two taps and sends nothing by itself |
| III. The service decides, guarded | The model, its key, the hint and the limits are in the service. The route checks the caller and charges the quota like every AI route. The site only stops at 2 minutes and shows |
| IV. No language is special | The hint is written from the language names in the catalog and the user's settings |
| V. Smallest thing | Create only, no live text, no retry of a kept recording. It answers: does Mannu speak, or go back to typing? |
| VI. Learning before speed | Four new techniques, each taught before its code (see Order of Work) |

**Result**: passes, before the research and after the design. No exceptions.

## Project Structure

### Documentation (this feature)

```text
specs/001-voice-input/
├── spec.md
├── plan.md
├── research.md               # what was measured and decided
├── data-model.md             # the recording, the request and the button's states
├── contracts/transcriptions.md
├── quickstart.md             # how to check that it works
└── tasks.md                  # comes next
```

### Source Code (repository root)

```text
services/packs/
├── learn/07_toy_transcribe.py        # done: the smallest transcription
├── src/packs/transcribe.py           # new: Transcriber, the hint, the call to OpenRouter
├── src/packs/routes/transcriptions.py # new: the thin route
├── src/packs/config.py, deps.py, main.py, models.py, errors.py   # small additions
└── tests/test_transcribe.py          # new

web/src/app/
├── learn/recorder-toy-page.*         # new: a toy page to see MediaRecorder work
├── core/voice-recorder.ts            # new: microphone to recording, knows nothing about the chat
├── core/packs-api.ts                 # one more method
├── chat/dictation/dictation.ts                 # new: the states, from tap to text
├── chat/dictation/dictate-button.{ts,html}     # new: the button
└── chat/chat-page.{ts,html}, privacy-page.html   # small changes
web/e2e/dictation.spec.ts             # new
```

**Structure Decision**: the existing structure. Recording (`VoiceRecorder`) is apart from the chat, so
another text box can use it later.

## Order of Work

Two pull requests, the service first, so the site never calls a route that is not there.

| Step | What is new, taught before the code | Result |
|---|---|---|
| 1 | Sending a file over HTTP: multipart, and why not base64 | The route receives a recording and answers with a fixed text |
| 2 | The hint: what `language` and `prompt` change in a speech model | The route returns real text; quota, limits, failures, tests |
| | | **Pull request 1: the service** |
| 3 | The microphone in a browser: permission, `MediaStream`, `MediaRecorder`, chunks | A toy page that records and plays back |
| 4 | A small state machine with signals | The button works in Create, with its messages in four languages |
| 5 | Nothing new | Privacy page, e2e, docs, all browsers checked |
| | | **Pull request 2: the site** |

There is a stop after every step.
