"""Which model answers: OpenRouter when its key is set, else Gemini, else a clear error."""

import pytest

from packs.config import Settings
from packs.look import GeminiDesigner, OpenRouterDesigner, build_designer
from packs.suggester import GeminiSuggester, OpenRouterSuggester, build_suggester


def settings(**values) -> Settings:
    return Settings(_env_file=None, **values)


def test_openrouter_wins_when_its_key_is_set():
    both = settings(openrouter_api_key="or-key", gemini_api_key="g-key", llm_model="@preset/test")
    suggester = build_suggester(both)
    designer = build_designer(both)
    assert isinstance(suggester, OpenRouterSuggester)
    assert isinstance(designer, OpenRouterDesigner)
    assert suggester.model_name == designer.model_name == "@preset/test"


def test_gemini_is_the_fallback():
    only_gemini = settings(gemini_api_key="g-key", gemini_model="gemini-test")
    assert isinstance(build_suggester(only_gemini), GeminiSuggester)
    assert isinstance(build_designer(only_gemini), GeminiDesigner)


def test_no_model_is_a_clear_error():
    with pytest.raises(ValueError, match="OPENROUTER_API_KEY"):
        build_suggester(settings())
    with pytest.raises(ValueError, match="OPENROUTER_API_KEY"):
        build_designer(settings())
