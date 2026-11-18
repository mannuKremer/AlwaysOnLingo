"""The language model behind the AI features: OpenRouter through LangChain when its key is set,
otherwise Gemini directly. Each feature keeps its own small protocol (Suggester, LookDesigner), so the
provider is chosen here once and the rest of the service never knows which one answers."""

from .config import Settings

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"


def uses_openrouter(settings: Settings) -> bool:
    return bool(settings.openrouter_api_key)


def model_label(settings: Settings) -> str:
    return settings.llm_model if uses_openrouter(settings) else settings.gemini_model


def openrouter_chat(settings: Settings, temperature: float):
    """A LangChain chat model on OpenRouter's OpenAI compatible API. LangChain traces every call to
    LangSmith by itself when tracing is on (tracing.py), so there is no wrapper as for Gemini."""
    from langchain_openai import ChatOpenAI  # imported here so tests never need it configured

    return ChatOpenAI(
        model=settings.llm_model,
        api_key=settings.openrouter_api_key,
        base_url=OPENROUTER_BASE_URL,
        temperature=temperature,
        default_headers={
            "HTTP-Referer": settings.openrouter_app_url,
            "X-OpenRouter-Title": settings.openrouter_app_title,
        },
    )
