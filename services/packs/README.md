# packs

The first AlwaysOnLingo service. It turns what a user writes (an intent like "I am moving to Berlin for a fintech job", or a piece of text) into a list of words to learn in their track.

## How it works

1. `POST /suggest` receives the text, the target and helper languages, an optional level and a count.
2. A language model (through OpenRouter with LangChain, or Gemini as the fallback, behind a small `Suggester` protocol) proposes words as structured output, validated with Pydantic.
3. Retrieve first: every word is looked up in the verified catalog, the same `concepts/vN.json` the app downloads from the CDN, by its target form and by its English base form. A match keeps the catalog's reviewed translation and is marked `verified`; anything else is returned as generated and unverified.
4. Duplicates are removed and the list is cut to the requested count.

Nothing is stored yet. Saving packs, jobs for long requests, tracing with LangSmith, evals, RAG with embeddings and LangGraph come next.

## Who may call

`src/packs/access.py` decides, before anything else runs:

1. `Authorization: Bearer <token>`: a Supabase access token from the web app. Its signature is checked against the project's public keys (fetched once from `/auth/v1/.well-known/jwks.json` and cached, 30 seconds of clock leeway), the sign in method (`app_metadata.provider`, set only by Supabase) must be one of `SIGN_IN_PROVIDERS` (Google in production, so nobody can claim an email they do not own), and its email must be in the `invites` table. 401 for a missing or bad token, 403 for another sign in method or when not invited, 503 when the keys cannot be fetched.
2. `X-API-Key`: the iPhone app, until it has accounts.
3. Then the daily quota, through the database function `consume_quota`, which checks and counts in one step. 429 with `Retry-After` when a limit is reached. Only a valid request about to reach the model is counted, and when the model then fails the request is given back (`refund_quota`).

`GET /me` runs the same checks without the quota and answers who the caller is. The web app asks it right after sign in, so someone who is not invited sees it at once instead of after a first message.

To try it against the local Supabase (`supabase start` in the repository root), set `SUPABASE_URL=http://127.0.0.1:54321` and `SUPABASE_SECRET_KEY` from `supabase status -o env`, set `SIGN_IN_PROVIDERS=["google","email"]`, for the web chat's memory `CHAT_DATABASE_URL=postgresql://packs_chat:local-chat-password@127.0.0.1:54322/postgres`, and sign in as the local test user from `supabase/seed.sql` (created and invited by `supabase db reset`): in the web app's development form, or with a password sign in to `/auth/v1/token?grant_type=password` for a raw token.

## Long term memory

With `MEMORY_ENABLED=true` the chat remembers, across conversations, the words a user said they know, and keeps them out of new lists. Each word belongs to a user and a target language, in the schema `memory` of the chat's database. They may name the word in any language: the model gives what they wrote and the word they are learning, and the code checks it against the list and the catalog (`_in_target` in `chat.py`). A turn reads the memory before the answer and adds to it after a turn that succeeded; when it cannot be read or saved, the turn goes on without it.

The user sees and changes it, for free: `GET /memory` (everything, and their switch), `PATCH /memory` (`{"enabled": false}`), `DELETE /memory` (everything; the switch stays) and `DELETE /memory/known-words/{id}`. These work also with `MEMORY_ENABLED=false`, where `GET` says `"available": false`: what was remembered can always be seen and deleted.

To delete one user's memory by hand (someone asked for their account to be deleted), in the Supabase SQL editor, with the user's id from Authentication:

```sql
delete from memory.known_words where owner = 'user:<uuid>';
delete from memory.settings where owner = 'user:<uuid>';
```

LangSmith traces hold what the user wrote and are not deleted with it.

## Run locally

```
cd services/packs
cp .env.example .env        # then fill in OPENROUTER_API_KEY and LLM_MODEL
uv sync
uv run python run.py         # or in PyCharm: right click run.py, then Run or Debug
```

Open http://127.0.0.1:8001/docs to try `/suggest` from the browser. In PyCharm, set the interpreter to `services/packs/.venv/bin/python` first.

When the model provider is busy, `/suggest` answers 503 with the reason, so clients know they may retry. To try another model, change `LLM_MODEL` in `.env` (a model or an OpenRouter preset) and restart.

## Run in a container

The same image that runs in the cloud, built and run on the Mac (needs Docker Desktop or OrbStack running):

```
docker build -t packs .
docker run --rm -p 8080:8080 --env-file .env packs
```

Then open http://localhost:8080/docs. `.env` stays outside the image (see `.dockerignore`); values in it must not be quoted.

## Deploy to Cloud Run

Google Cloud project `alwaysonlingo`, region `europe-west1`. A merge to main that changes this folder deploys by itself: the `Packs service` workflow runs the tests, builds the image, pushes it to Artifact Registry and deploys it with every setting listed in the workflow (Run workflow in GitHub Actions does the same by hand). It signs in to Google through Workload Identity Federation (`infra/setup-github-deploy.sh`), so no Google key is stored in GitHub.

Behind the site, Firebase Hosting forwards `/api/...` with the prefix, so every route also answers under `/api`.

The cloud service calls models through OpenRouter (`openrouter-api-key` in Secret Manager, `LLM_MODEL=@preset/lingo`); the preset lives in the OpenRouter account that owns the key. Gemini stays configured as the fallback: deleting the OpenRouter secret from the workflow and deploying again switches back to it.

The web chat searches the web through Tavily (`tavily-api-key` in Secret Manager). The secret must exist before a deploy that names it; without research, delete it from the workflow.

The cloud service traces to LangSmith (`langsmith-api-key` in Secret Manager, a Tracing Only key) in the project `alwaysonlingo-prod`, apart from local traces in `alwaysonlingo`. Each trace holds what the user wrote, so the privacy page says so. Without tracing, delete the secret from the workflow.

By hand, as a fallback: once `gcloud auth login`, `gcloud config set project alwaysonlingo`, `gcloud config set run/region europe-west1`. Then, from this folder (the workflow also sets `SUPABASE_URL` and the secrets `SUPABASE_SECRET_KEY=supabase-secret-key:latest`, `CHAT_DATABASE_URL=chat-database-url:latest` and `TAVILY_API_KEY=tavily-api-key:latest`):

```
gcloud run deploy packs \
  --source . \
  --allow-unauthenticated \
  --set-secrets=OPENROUTER_API_KEY=openrouter-api-key:latest,GEMINI_API_KEY=gemini-api-key:latest,PACKS_API_KEY=packs-api-key:latest \
  --set-env-vars=LLM_MODEL=@preset/lingo,GEMINI_MODEL=gemini-flash-lite-latest \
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

It needs `LANGSMITH_EVAL_API_KEY` (a Personal Access Token) and a model key (`OPENROUTER_API_KEY`, or `GEMINI_API_KEY`) in `.env`, and costs about eight model calls. Each run is an experiment in LangSmith (Datasets & Experiments); run again after a change with another `--name` and compare the two side by side.

## Code layout

```
src/packs/
  main.py       the app: /api prefix middleware, routers, logic errors to HTTP (ModelUnavailable -> 503)
  routes/       one APIRouter per feature, kept thin: validate, check the caller and the quota, call the logic
  deps.py       dependencies the routes ask for: the catalog, the models, the transcriber
  suggest.py    words: ask the model, then match against the catalog (no FastAPI here)
  transcribe.py dictation: the hint, the speech model on OpenRouter (no FastAPI here)
  look.py       looks: the prompt, the model, contrast corrections (no FastAPI here)
  suggester.py, llm.py, catalog.py, access.py, models.py, config.py, tracing.py, errors.py
```

The logic never imports FastAPI, so the evals call it directly without a server.

## Configuration

All settings come from the environment (or `.env`, which git ignores). See `.env.example`.

| Variable | Meaning |
|---|---|
| `OPENROUTER_API_KEY` | OpenRouter key; when set, every AI feature goes through OpenRouter with LangChain. Never commit it. |
| `LLM_MODEL` | OpenRouter model or preset (`@preset/<name>`) that supports structured output, default `@preset/lingo` (Gemini 3.5 Flash Lite, then Gemini 3.1 Flash Lite, then Claude Haiku 5.5, with no reasoning settings: Gemini 3.5 Flash Lite refuses requests that turn reasoning off). |
| `TRANSCRIPTION_MODEL`, `TRANSCRIPTION_TIMEOUT_SECONDS` | The speech model of `/transcriptions` on OpenRouter (default `openai/gpt-transcribe`; there is no Gemini fallback), and how long one recording may take (30). |
| `OPENROUTER_APP_URL`, `OPENROUTER_APP_TITLE` | How the app is named on openrouter.ai (defaults: the site's address, `AlwaysOnLingo`). |
| `GEMINI_API_KEY` | Google AI Studio key, the fallback when there is no OpenRouter key. Never commit it. |
| `GEMINI_MODEL` | Gemini model name, default `gemini-flash-latest`. |
| `PACKS_API_KEY` | Shared secret the iPhone app sends in `X-API-Key`. In the cloud, from Secret Manager; locally `local-dev`, the key the Dev app (Debug build) sends. Empty with no `SUPABASE_URL` disables every check, for local development only. |
| `SUPABASE_URL` | Supabase project, for signed in users and the quota. Empty: only the API key, no quota. |
| `SUPABASE_SECRET_KEY` | Supabase secret key (`sb_secret_...`): reads the invite list and counts usage. Never commit it. |
| `CHAT_DATABASE_URL` | Postgres connection string for the role `packs_chat` (schema `chat`): where the web chat keeps conversations. Empty: kept in memory. In the cloud, the session pooler address; never commit it. |
| `MEMORY_ENABLED` | Long term memory: the chat remembers across conversations the words a user said they know. Default `false`, for everybody; when `true`, each user still has a switch of their own. Kept in the schema `memory` of the same database. |
| `SIGN_IN_PROVIDERS` | Sign in methods whose email counts for the invite list, as JSON. Default `["google"]`; add `"email"` only locally. |
| `USER_DAILY_LIMIT`, `APP_DAILY_LIMIT`, `SYSTEM_DAILY_LIMIT` | Requests a day per signed in user (50), for the iPhone key (100) and for the whole system (500). |
| `CATALOG_BASE_URL` | Public CDN folder with `manifest.json`. |
| `TAVILY_API_KEY` | Tavily key for the web chat's web search (three results of basic depth, one credit per search). Empty: the chat answers without searching. Never commit it. |
| `LANGSMITH_API_KEY` | LangSmith key (type Tracing Only). When set, every model request (`/suggest`, `/look`, the chat and its research) becomes a trace: the request, the model call with tokens and latency, and the catalog matching. Empty turns tracing off; tests always run with it off. |
| `LANGSMITH_PROJECT` | LangSmith project for the traces, default `alwaysonlingo`. |
| `LANGSMITH_EVAL_API_KEY` | For evals only: a LangSmith Personal Access Token, since evals read and write datasets. Never set in the cloud service. |
