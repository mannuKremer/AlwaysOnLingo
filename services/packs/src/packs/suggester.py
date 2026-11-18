"""Asks a language model which words fit what the user wrote.

The model is behind a small protocol, so Gemini today and Claude tomorrow is a change of one class,
and tests use a fake without any network.
"""

from typing import Protocol

from .config import Settings
from .llm import openrouter_chat, uses_openrouter
from .models import ModelAnswer, ModelWord

LEVELS = {1: "basic", 2: "intermediate", 3: "advanced"}


def build_prompt(
    text: str, target: str, helper: str, level: int | None, count: int, locale: str = "en"
) -> str:
    level_line = (
        f"Choose words at the {LEVELS[level]} level (1 basic, 2 intermediate, 3 advanced)."
        if level
        else "Choose words at any level, and rate each one (1 basic, 2 intermediate, 3 advanced)."
    )
    return f"""You help a person learn vocabulary in {target}. They already know {helper}.

They wrote the text below. It is either an intent (a situation they are preparing for, like a new job
or a move) or material (an article, a story, a list). Choose the {count} words that would help them most:
for an intent, the words they will need in that situation; for material, the important words in it.

Rules:
- word: in {target}, in its dictionary base form (infinitive for verbs, singular for nouns).
- translation: the most natural {helper} equivalent of that meaning, in its base form.
- english: the English base form of the same meaning; verbs start with "to ".
- level: 1, 2 or 3.
- reason: a few words on why it fits, written in the language whose code is "{locale}" (the language
  the person reads the app in), whatever the language of the text.
- Content words only: no names, no numbers, no function words like articles or particles.
- No duplicates, and one meaning per word.
- {level_line}

Text:
\"\"\"
{text}
\"\"\""""


class Suggester(Protocol):
    model_name: str

    async def suggest(self, prompt: str) -> list[ModelWord]: ...


class GeminiSuggester:
    def __init__(self, api_key: str, model_name: str):
        from google import genai  # imported here so tests never need the SDK configured
        from langsmith.wrappers import wrap_gemini

        # The wrapper records each model call (prompt, answer, tokens, latency) when tracing is on,
        # and does nothing otherwise.
        self._client = wrap_gemini(genai.Client(api_key=api_key), chat_name="gemini")
        self.model_name = model_name

    async def suggest(self, prompt: str) -> list[ModelWord]:
        from google.genai import types

        response = await self._client.aio.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ModelAnswer,
                temperature=0.3,
            ),
        )
        answer = response.parsed
        if not isinstance(answer, ModelAnswer):
            answer = ModelAnswer.model_validate_json(response.text or "{}")
        return answer.words


class OpenRouterSuggester:
    def __init__(self, settings: Settings):
        # json_schema: the schema is sent to the model, which answers in exactly that shape.
        self._chain = openrouter_chat(settings, temperature=0.3).with_structured_output(
            ModelAnswer, method="json_schema"
        )
        self.model_name = settings.llm_model

    async def suggest(self, prompt: str) -> list[ModelWord]:
        answer = await self._chain.ainvoke(prompt)
        if not isinstance(answer, ModelAnswer):
            raise ValueError("The model did not answer in the expected shape")
        return answer.words


def build_suggester(settings: Settings) -> Suggester:
    """OpenRouter when its key is set, Gemini otherwise; ValueError when neither is configured."""
    if uses_openrouter(settings):
        return OpenRouterSuggester(settings)
    if settings.gemini_api_key:
        return GeminiSuggester(settings.gemini_api_key, settings.gemini_model)
    raise ValueError("No model configured: set OPENROUTER_API_KEY or GEMINI_API_KEY")
