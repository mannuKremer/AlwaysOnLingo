# packs

The first AlwaysOnLingo service. It turns what a user writes (an intent like "I am moving to Berlin for a fintech job", or a piece of text) into a list of words to learn in their track.

## How it works

1. `POST /suggest` receives the text, the target and helper languages, an optional level and a count.
2. A language model (Gemini Flash to start, behind a small `Suggester` protocol) proposes words as structured output, validated with Pydantic.
3. Retrieve first: every word is looked up in the verified catalog, the same `concepts/vN.json` the app downloads from the CDN, by its target form and by its English base form. A match keeps the catalog's reviewed translation and is marked `verified`; anything else is returned as generated and unverified.
4. Duplicates are removed and the list is cut to the requested count.

Nothing is stored yet. Saving packs, jobs for long requests, tracing with LangSmith, evals, RAG with embeddings and LangGraph come next.

## Run locally

```
cd services/packs
cp .env.example .env        # then fill in GEMINI_API_KEY
uv sync
uv run python run.py         # or in PyCharm: right click run.py, then Run or Debug
```

Open http://127.0.0.1:8001/docs to try `/suggest` from the browser. In PyCharm, set the interpreter to `services/packs/.venv/bin/python` first.

When the model provider is busy, `/suggest` answers 503 with the reason, so clients know they may retry. To try a lighter model, change `GEMINI_MODEL` in `.env` and restart.

## Test

```
uv run pytest
uv run ruff check .
```

Tests use a fake model and a small in memory catalog, so they need no network and no keys.

## Configuration

All settings come from the environment (or `.env`, which git ignores). See `.env.example`.

| Variable | Meaning |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio key. Never commit it. |
| `GEMINI_MODEL` | Model name, default `gemini-flash-latest`. |
| `PACKS_API_KEY` | Shared secret clients send in `X-API-Key`. Empty disables the check, for local development only. |
| `CATALOG_BASE_URL` | Public CDN folder with `manifest.json`. |
