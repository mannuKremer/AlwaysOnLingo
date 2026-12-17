# Personal word packs and the packs service

Roadmap item 2: the idea, and the decisions and measurements of each step, in order.


Every person gets the words that matter to them.

Inputs, all reduced to text plus intent:
- Intent: "I am moving to a fintech company in Berlin".
- Material: an article, a file, a word list, a photo of a sign, menu or book page.

Pipeline: understand the input and propose candidates (words for the intent, or words extracted from the material, reduced to base form, filtered by the user's level), resolve each candidate to a concept by word and meaning, complete what is missing (translations, transliteration, level, category), save as a pack, and let the user remove known words and flag wrong translations.

Retrieve first, generate the gap: candidates found in the catalog are reused; missing ones are generated and saved to the shared catalog with a `generated` status, shown to the user at once, and promoted to `approved` after review when many users keep them. The catalog grows exactly where people need it. Concepts are shared; packs are private, and source documents are never stored.

Needs: the packs service (`services/packs`) calling the Claude API, tables `packs` and `pack_items`, accounts (Supabase Auth with Sign in with Apple), later embeddings and pgvector for matching by meaning.

First version, for Mannu only and without accounts: one text field in the app (intent or pasted text), one pack of a few dozen words rotating on the Lock Screen, exact matching, generation for the rest.

Step 1, done: `services/packs` with `POST /suggest` (model suggestions as structured output, exact catalog matching by target form and English base form, verified or generated per word, nothing stored). Step 2, done: it runs with a real Gemini key (`gemini-flash-lite-latest`; the full Flash model often answered 503 on the free tier), a model or catalog failure is a clear 503, and the Create tab in the Dev app calls it on the Mac.

Running it for the Dev app: start `services/packs/run.py` (PyCharm or `uv run python run.py`), which listens on the whole local network on port 8001. The Dev build points to `http://<Mac local host name>.local:8001` (build setting `PACKS_BASE_URL`, Debug only; `NSAllowsLocalNetworking` lets plain http reach it). It sends `X-API-Key: local-dev` (build setting `PACKS_API_KEY`, Debug only; Release gets the real key from Xcode Cloud), so the service's `.env` needs `PACKS_API_KEY=local-dev`: with `SUPABASE_URL` set, as for the web app, an empty key opens nothing and the Dev app gets 401. The iPhone and the Mac must be on the same Wi‑Fi, without a VPN. If the Mac answers on `localhost` but the iPhone times out, the macOS firewall is blocking Python: allow it in System Settings, Network, Firewall, Options.

Step 3, done: the service runs in a container (`Dockerfile`, dependencies installed from `uv.lock` in their own layer, a non root user, `PORT` from the platform) and is deployed to Cloud Run with its secrets from Secret Manager. Deploying by hand, from `services/packs` with gcloud logged in to the project: `gcloud run deploy packs --source .` with the flags in `services/packs/README.md`. Cloud Build builds the image on Intel, so the Mac's ARM image is only for local tries. The build service account needed the role `roles/run.builder`, and the runtime account `roles/secretmanager.secretAccessor`.

Step 4: the production app talks to the Cloud Run service: its address is `PACKS_BASE_URL` for Release, and the API key comes from the Xcode Cloud secret `PACKS_API_KEY` at build time, never from the repo. A key inside an app can be extracted by a determined person, so it only stops casual use; the real protection is accounts with a per user quota.

Step 5: LangSmith tracing (`tracing.py`). With `LANGSMITH_API_KEY` set (a Tracing Only key, write only), every `/suggest` becomes a trace in the project `alwaysonlingo`: the request, the Gemini call through `wrap_gemini` (prompt, JSON answer, tokens, latency) and `match_catalog`. Without the key nothing is sent; tests force `LANGSMITH_TRACING=false`. The cloud service traces too (November 23): `langsmith-api-key` in Secret Manager, in the LangSmith project `alwaysonlingo-prod`, apart from local tries in `alwaysonlingo`; the privacy page says that what users write is kept there.

Step 6: the first eval (`evals/suggest_eval.py`, run by hand on the Mac). Eight fixed requests across tracks and levels in the LangSmith dataset `packs-suggest-v1`, the real pipeline as the target, and two code evaluators in `src/packs/evaluators.py`: `level_match` (share of words at or below the requested level) and `catalog_rate` (share from the catalog). It uses its own key, `LANGSMITH_EVAL_API_KEY` (Personal Access Token). The same key lets `evals/fetch_trace.py <trace or thread id>` download a trace (or every turn of a chat thread) from the local and `-prod` projects to `services/packs/traces/` (ignored by git), to read or analyze it outside LangSmith. Why: the first trace showed basic level requests returning level 2 words, both because the model rates honestly against a prompt that asks for relevance and a level at once, and because catalog words keep the catalog's level. Measure first, then fix, then measure again. Next evaluator: relevance, with a model as judge.

Baseline (October 31, experiment `baseline-bbbf7305`, `gemini-flash-lite-latest`, 10 words per request): `level_match` 0.65, `catalog_rate` 0.70, median latency about 1.8 seconds. What it showed:
- The level problem is in level 1 requests: doctor in Moscow 0.30, cafe in Rome 0.40, restaurant in Milan 0.50. Level 2 requests scored 0.50 to 1.00.
- `level_match` is blind at level 3: it counts words at or below the requested level, and no word is above 3, so a level 3 request always scores 1.00. The average is flattered by the two level 3 requests. Fix the evaluator too (for example score only requests below level 3, or penalize words far below the level).
- `catalog_rate` was lowest for the Haifa apartment (en with ru, 0.30) and the job interview (it with en, 0.40). Suspected cause for Haifa: the matching bug below (a concept without one of the track languages); not yet checked in the traces.
- Matching fix (November 16): the catalog index keeps every concept for a form, in rank order, and `Catalog.find(..., having=(target, helper))` returns the first one with both languages of the track. Before, the first concept with that form won even without the target or helper form (for example a psychometric word in English and Hebrew only), and the word was shown as generated. Not yet measured against the baseline.
- Not yet checked: whether the words above the level come from the model or from the catalog. Open the doctor in Moscow row and look at each word's level and source; that decides the fix.
Paused here to build the web app; resume from this point.

Moved to OpenRouter (November 16). The first preset (`@preset/course-default`, free models first) took about 11 seconds for words and 27 for a look: Nemotron, a free reasoning model, spent about 90% of its tokens thinking and sometimes returned broken colors. A preset of its own, `@preset/lingo` (November 17): Gemini 3.5 Flash Lite, Gemini 3.1 Flash Lite, Claude Haiku 5.5 as fallbacks, no reasoning settings (Gemini 3.5 Flash Lite refuses `reasoning.enabled: false`, and does not think by default anyway). About 2.5 seconds for words and 2 for a look. OpenRouter caches a preset for a few minutes after an edit. The cloud service moved too (November 21): `openrouter-api-key` in Secret Manager, passed by the `Packs service` workflow with `LLM_MODEL=@preset/lingo`; the Gemini key stays as the fallback.

Next: the eval run again to measure the matching fix against the baseline, tracing in the cloud service, a fix for the level (and for `level_match` at level 3) measured against the baseline, and Google sign in on the production iPhone app (step 8 of the web app, below).
