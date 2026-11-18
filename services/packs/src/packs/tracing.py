"""LangSmith tracing, switched on only when a LangSmith key is configured.

Every /suggest or /look request becomes one trace: the whole request, the model call (prompt, JSON answer,
tokens, latency) and, for words, the catalog matching. Without a key nothing is sent anywhere.
"""

import os

from .config import Settings


def configure_tracing(settings: Settings) -> bool:
    """Turns tracing on for this process when LANGSMITH_API_KEY is set. Returns whether it is on.

    The LangSmith SDK reads its settings from the environment, while ours may come from .env, so they are
    copied over. LANGSMITH_TRACING=false (as the tests set it) always wins.
    """
    if not settings.langsmith_api_key or os.environ.get("LANGSMITH_TRACING", "").lower() == "false":
        return False
    os.environ.setdefault("LANGSMITH_API_KEY", settings.langsmith_api_key)
    os.environ.setdefault("LANGSMITH_PROJECT", settings.langsmith_project)
    os.environ["LANGSMITH_TRACING"] = "true"
    return True


def request_only(inputs: dict) -> dict:
    """For @traceable: keep only the request; the catalog and the model client are big objects with
    nothing to read in a trace."""
    return {"request": inputs.get("request")}
