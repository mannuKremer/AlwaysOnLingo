"""The language model behind the AI features: OpenRouter through LangChain when its key is set,
otherwise Gemini directly.

Every feature asks the same question: "answer this prompt in the shape of this Pydantic model". So the
provider classes live here once, generic over that shape, and each feature only names its own:
Suggester, LookDesigner and ChatModel are all a StructuredModel of a different answer. Tests replace them
with fakes that have the same `answer` method, without any network.

Every answer has a time limit (LLM_TIMEOUT_SECONDS). The HTTP clients get it too, but theirs counts
each wait on its own (connecting, each piece of a stream), so a slow stream could go on for ever; the
answer as a whole is cut with asyncio.timeout, and a model that runs out of time raises TimeoutError,
which every feature already turns into ModelUnavailable.
"""

import asyncio
from collections.abc import Callable
from typing import Protocol

from langchain_core.utils.function_calling import convert_to_openai_tool
from langchain_core.utils.json import parse_partial_json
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
        # Each HTTP request. The research loop's tool calls have this limit and the research budget.
        timeout=settings.llm_timeout_seconds,
        # The SDK retries twice by default, each with the full timeout: once is enough.
        max_retries=1,
        default_headers={
            "HTTP-Referer": settings.openrouter_app_url,
            "X-OpenRouter-Title": settings.openrouter_app_title,
        },
    )


# Called with the answer as far as the model has written it: the partial JSON, parsed to a dict.
type OnPartial = Callable[[dict], None]


class StructuredModel[T: BaseModel](Protocol):
    """A model that answers a prompt in the shape T. With on_partial, a model that can stream shows the
    answer while it writes it; one that cannot just answers."""

    model_name: str

    async def answer(self, prompt: str, on_partial: OnPartial | None = None) -> T: ...


class OpenRouterModel[T: BaseModel]:
    def __init__(self, settings: Settings, schema: type[T], temperature: float):
        # json_schema: the schema is sent to the model, which answers in exactly that shape.
        self._chain = openrouter_chat(settings, temperature).with_structured_output(
            schema, method="json_schema"
        )
        # The same schema for a streamed answer: with_structured_output parses only the whole reply,
        # so the stream asks for the shape itself and reads the raw text (learn/06_toy_streamed_output.py).
        self._streaming = openrouter_chat(settings, temperature).bind(
            response_format={
                "type": "json_schema",
                "json_schema": {
                    "name": schema.__name__,
                    "schema": convert_to_openai_tool(schema)["function"]["parameters"],
                    "strict": False,
                },
            }
        )
        self.schema = schema
        self.model_name = settings.llm_model
        self.timeout = settings.llm_timeout_seconds

    async def answer(self, prompt: str, on_partial: OnPartial | None = None) -> T:
        async with asyncio.timeout(self.timeout):
            if on_partial:
                return await self._streamed(prompt, on_partial)
            answer = await self._chain.ainvoke(prompt)
        if not isinstance(answer, self.schema):
            raise ValueError("The model did not answer in the expected shape")
        return answer

    async def _streamed(self, prompt: str, on_partial: OnPartial) -> T:
        """The answer token by token: after each one, what is written so far is parsed as partial JSON
        (its open strings and brackets closed) and shown to on_partial. The whole text is validated
        at the end, like a plain answer."""
        text = ""
        async for chunk in self._streaming.astream(prompt):
            if isinstance(chunk.content, str) and chunk.content:
                text += chunk.content
                partial = parse_partial_json(text)
                if isinstance(partial, dict):
                    on_partial(partial)
        return self.schema.model_validate_json(text)


class GeminiModel[T: BaseModel]:
    def __init__(
        self, api_key: str, model_name: str, schema: type[T], temperature: float, timeout_seconds: float
    ):
        from google import genai  # imported here so tests never need the SDK configured
        from google.genai import types
        from langsmith.wrappers import wrap_gemini

        # The wrapper records each model call (prompt, answer, tokens, latency) when tracing is on,
        # and does nothing otherwise. The SDK's timeout is in milliseconds.
        client = genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=int(timeout_seconds * 1000))
        )
        self._client = wrap_gemini(client, chat_name="gemini")
        self.schema = schema
        self.temperature = temperature
        self.model_name = model_name
        self.timeout = timeout_seconds

    async def answer(self, prompt: str, on_partial: OnPartial | None = None) -> T:
        """The whole answer at once: on_partial is never called."""
        from google.genai import types

        async with asyncio.timeout(self.timeout):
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
        return GeminiModel(
            settings.gemini_api_key, settings.gemini_model, schema, temperature, settings.llm_timeout_seconds
        )
    raise ValueError("No model configured: set OPENROUTER_API_KEY or GEMINI_API_KEY")
