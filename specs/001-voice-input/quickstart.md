# Quickstart: Checking Voice Input

## Before

`OPENROUTER_API_KEY` in `services/packs/.env`, and the 11 recordings (outside the repository).

## The service

1. `cd services/packs && uv run ruff check . && uv run ruff format --check . && uv run pytest -q`
2. `uv run python run.py`, then send one recording to `POST /transcriptions` (see
   [the contract](./contracts/transcriptions.md)). The text comes back.
3. Send 4 seconds of silence: an empty text, and the quota did not move.
4. Send all 11 recordings: at least 9 need no more than two words corrected (SC-002).

## The site

1. `cd web && npm test`, `npm run lint`, `npm run format:check`, `npm run i18n:check`, `npm run e2e`
2. `npm start`, sign in, open Create, and go through the acceptance scenarios of the
   [spec](./spec.md) by hand: dictate into an empty box and into one with text, refuse the microphone,
   record silence, leave the page while recording, wait for the 2 minutes to end.
3. The same first scenario in Chrome, Safari, Edge and Firefox, and on a phone (SC-004). A phone needs
   HTTPS for the microphone, so it is checked on the live site.
4. Ten recordings of up to 15 seconds: the text within 3 seconds in at least 9 (SC-001).

## After it is online

The logs of the service and LangSmith hold no recording (SC-005). Two weeks later: does Mannu speak, or
type (SC-006)?
