"""LangSmith tracing, switched on only when a LangSmith key is configured.

Every /suggest request becomes one trace: the whole request, the call to Gemini (prompt, JSON answer,
tokens, latency) and the catalog matching. Without a key nothing is sent anywhere.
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
