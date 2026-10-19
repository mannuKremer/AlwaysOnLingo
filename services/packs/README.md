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

## Run in a container

The same image that runs in the cloud, built and run on the Mac (needs Docker Desktop or OrbStack running):

```
docker build -t packs .
docker run --rm -p 8080:8080 --env-file .env packs
```

Then open http://localhost:8080/docs. `.env` stays outside the image (see `.dockerignore`); values in it must not be quoted.

## Deploy to Cloud Run

Google Cloud project `alwaysonlingo`, region `europe-west1`. Once: `gcloud auth login`, `gcloud config set project alwaysonlingo`, `gcloud config set run/region europe-west1`. Then, from this folder:

```
gcloud run deploy packs \
  --source . \
  --allow-unauthenticated \
  --set-secrets=GEMINI_API_KEY=gemini-api-key:latest,PACKS_API_KEY=packs-api-key:latest \
  --set-env-vars=GEMINI_MODEL=gemini-flash-lite-latest \
  --max-instances=2 \
  --memory=512Mi
```

Cloud Build builds the image from the `Dockerfile`, and Cloud Run serves it as a new revision. The secrets come from Secret Manager; the service answers only requests with the right `X-API-Key`. To try it:

```
curl -X POST https://packs-290055998223.europe-west1.run.app/suggest \
  -H 'Content-Type: application/json' \
  -H "X-API-Key: $(gcloud secrets versions access latest --secret=packs-api-key)" \
  -d '{"text": "moving to Haifa", "target": "en", "helper": "he"}'
```

## Test

```
uv run pytest
uv run ruff check .
```

Tests use a fake model and a small in memory catalog, so they need no network and no keys.

## Evals

Unit tests check our code with a fake model; evals measure how well the real model does. `evals/suggest_eval.py` runs the real pipeline over a fixed dataset of eight requests kept in LangSmith (`packs-suggest-v1`) and scores every response with the evaluators in `src/packs/evaluators.py`:

- `level_match`: share of words at or below the requested level.
- `catalog_rate`: share of words that came from the verified catalog.

```
uv run python -m evals.suggest_eval --name baseline
```

It needs `LANGSMITH_EVAL_API_KEY` (a Personal Access Token) and `GEMINI_API_KEY` in `.env`, and costs about eight model calls. Each run is an experiment in LangSmith (Datasets & Experiments); run again after a change with another `--name` and compare the two side by side.

## Configuration

All settings come from the environment (or `.env`, which git ignores). See `.env.example`.

| Variable | Meaning |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio key. Never commit it. |
| `GEMINI_MODEL` | Model name, default `gemini-flash-latest`. |
| `PACKS_API_KEY` | Shared secret clients send in `X-API-Key`. Empty disables the check, for local development only. |
| `CATALOG_BASE_URL` | Public CDN folder with `manifest.json`. |
| `LANGSMITH_API_KEY` | LangSmith key (type Tracing Only). When set, every `/suggest` request becomes a trace: the request, the Gemini call with tokens and latency, and the catalog matching. Empty turns tracing off; tests always run with it off. |
| `LANGSMITH_PROJECT` | LangSmith project for the traces, default `alwaysonlingo`. |
| `LANGSMITH_EVAL_API_KEY` | For evals only: a LangSmith Personal Access Token, since evals read and write datasets. Never set in the cloud service. |
