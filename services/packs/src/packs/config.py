"""Settings read from the environment (or a local .env file). Secrets never live in code."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # OpenRouter, through LangChain: every AI feature uses it when the key is set. LLM_MODEL is a model
    # ("openai/gpt-4o-mini") or a preset ("@preset/<name>"), by default the preset whose models support
    # structured output.
    openrouter_api_key: str = ""
    llm_model: str = "@preset/lingo"
    # Speech to text (transcribe.py), on OpenRouter only: without its key there is no dictation.
    transcription_model: str = "openai/gpt-transcribe"
    # App attribution on openrouter.ai (the Referer names the app, the title shows in the activity list).
    openrouter_app_url: str = "https://alwaysonlingo.web.app"
    openrouter_app_title: str = "AlwaysOnLingo"
    # Gemini directly: the fallback when there is no OpenRouter key.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-latest"
    # Shared secret for the X-API-Key header. Empty means no check, for local development only.
    packs_api_key: str = ""
    catalog_base_url: str = "https://cvmelcofukynpefksgom.supabase.co/storage/v1/object/public/content/"
    # How long the downloaded catalog is reused before checking the manifest again.
    catalog_ttl_seconds: int = 600
    # Supabase, for signed in users (the web app) and the daily quota. Empty URL: no sign in and no
    # quota, only the API key above. The secret key (sb_secret_...) reads the invite list and counts usage.
    supabase_url: str = ""
    supabase_secret_key: str = ""
    # Sign in methods whose email is trusted for the invite list. Production: Google only. Locally a test
    # user may sign in with a password: SIGN_IN_PROVIDERS=["google","email"].
    sign_in_providers: list[str] = ["google"]
    # The web chat's conversations (chat.py, conversations.py): a Postgres connection string for the role
    # packs_chat. Empty: conversations are kept in memory only, and forgotten when the service stops.
    chat_database_url: str = ""
    # Long term memory (memory.py): what the chat remembers about a user across conversations. Off for
    # everybody until the site shows it and the privacy page describes it.
    memory_enabled: bool = False
    # Requests a day. Every limit lives here; the database only applies them.
    user_daily_limit: int = 50
    app_daily_limit: int = 100
    system_daily_limit: int = 500
    # Tavily web search, for the chat's research step (search.py). Empty: the chat answers without searching.
    tavily_api_key: str = ""
    # Time limits, in seconds. A model or a search that hangs must not hold a turn, the quota and the
    # user's screen. The turn's budget is below the web app's 60 seconds without an event
    # (web/src/app/config.ts), so the service always says how a turn ended before the page gives up.
    llm_timeout_seconds: float = 30  # one model answer, streamed or not, retries included
    search_timeout_seconds: float = 10  # one web search
    research_timeout_seconds: float = 20  # the whole research step; after it the chat answers without notes
    transcription_timeout_seconds: float = 30  # one recording; two minutes of speech take 6 to 8
    turn_timeout_seconds: float = 55  # a whole chat turn; after it the turn fails with RUN_ERROR "timeout"
    # LangSmith tracing; empty key means tracing is off. A tracing only (write only) key is enough.
    langsmith_api_key: str = ""
    langsmith_project: str = "alwaysonlingo"
    # For evals only (evals/): a Personal Access Token, since evals read and write datasets.
    langsmith_eval_api_key: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
