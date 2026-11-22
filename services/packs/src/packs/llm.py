"""The language model behind the AI features: OpenRouter through LangChain when its key is set,
otherwise Gemini directly.

Every feature asks the same question: "answer this prompt in the shape of this Pydantic model". So the
provider classes live here once, generic over that shape, and each feature only names its own:
Suggester, LookDesigner and ChatModel are all a StructuredModel of a different answer. Tests replace them
with fakes that have the same `answer` method, without any network.
"""

from typing import Protocol

from pydantic import BaseModel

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


class StructuredModel[T: BaseModel](Protocol):
    """A model that answers a prompt in the shape T."""

    model_name: str

    async def answer(self, prompt: str) -> T: ...


class OpenRouterModel[T: BaseModel]:
    def __init__(self, settings: Settings, schema: type[T], temperature: float):
        # json_schema: the schema is sent to the model, which answers in exactly that shape.
        self._chain = openrouter_chat(settings, temperature).with_structured_output(
            schema, method="json_schema"
        )
        self.schema = schema
        self.model_name = settings.llm_model

    async def answer(self, prompt: str) -> T:
        answer = await self._chain.ainvoke(prompt)
        if not isinstance(answer, self.schema):
            raise ValueError("The model did not answer in the expected shape")
        return answer


class GeminiModel[T: BaseModel]:
    def __init__(self, api_key: str, model_name: str, schema: type[T], temperature: float):
        from google import genai  # imported here so tests never need the SDK configured
        from langsmith.wrappers import wrap_gemini

        # The wrapper records each model call (prompt, answer, tokens, latency) when tracing is on,
        # and does nothing otherwise.
        self._client = wrap_gemini(genai.Client(api_key=api_key), chat_name="gemini")
        self.schema = schema
        self.temperature = temperature
        self.model_name = model_name

    async def answer(self, prompt: str) -> T:
        from google.genai import types

        response = await self._client.aio.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=self.schema,
                temperature=self.temperature,
            ),
        )
        answer = response.parsed
        if not isinstance(answer, self.schema):
            answer = self.schema.model_validate_json(response.text or "{}")
        return answer


def build_model[T: BaseModel](settings: Settings, schema: type[T], temperature: float) -> StructuredModel[T]:
    """OpenRouter when its key is set, Gemini otherwise; ValueError when neither is configured."""
    if uses_openrouter(settings):
        return OpenRouterModel(settings, schema, temperature)
    if settings.gemini_api_key:
        return GeminiModel(settings.gemini_api_key, settings.gemini_model, schema, temperature)
    raise ValueError("No model configured: set OPENROUTER_API_KEY or GEMINI_API_KEY")
