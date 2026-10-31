"""Settings read from the environment (or a local .env file). Secrets never live in code."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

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
    # Requests a day. Every limit lives here; the database only applies them.
    user_daily_limit: int = 50
    app_daily_limit: int = 100
    system_daily_limit: int = 500
    # LangSmith tracing; empty key means tracing is off. A tracing only (write only) key is enough.
    langsmith_api_key: str = ""
    langsmith_project: str = "alwaysonlingo"
    # For evals only (evals/): a Personal Access Token, since evals read and write datasets.
    langsmith_eval_api_key: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
