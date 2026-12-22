"""Which model answers: OpenRouter when its key is set, else Gemini, else a clear error."""

import pytest

from packs.chat import build_chat_model
from packs.config import Settings
from packs.llm import GeminiModel, OpenRouterModel
from packs.look import build_designer
from packs.models import ModelAnswer, ModelChatAnswer, ModelLookAnswer, ModelTranslationCheck
from packs.suggester import build_suggester
from packs.translation_check import build_translation_judge

BUILDERS = [
    (build_suggester, ModelAnswer),
    (build_designer, ModelLookAnswer),
    (build_chat_model, ModelChatAnswer),
    (build_translation_judge, ModelTranslationCheck),
]


def settings(**values) -> Settings:
    return Settings(_env_file=None, **values)


@pytest.mark.parametrize(("build", "schema"), BUILDERS)
def test_openrouter_wins_when_its_key_is_set(build, schema):
    model = build(settings(openrouter_api_key="or-key", gemini_api_key="g-key", llm_model="@preset/test"))
    assert isinstance(model, OpenRouterModel)
    assert model.schema is schema
    assert model.model_name == "@preset/test"


@pytest.mark.parametrize(("build", "schema"), BUILDERS)
def test_gemini_is_the_fallback(build, schema):
    model = build(settings(gemini_api_key="g-key", gemini_model="gemini-test"))
    assert isinstance(model, GeminiModel)
    assert model.schema is schema


@pytest.mark.parametrize(("build", "schema"), BUILDERS)
def test_no_model_is_a_clear_error(build, schema):
    with pytest.raises(ValueError, match="OPENROUTER_API_KEY"):
        build(settings())
