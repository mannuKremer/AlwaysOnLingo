"""A spike: can the chat's structured answer arrive word by word, instead of all at once at the end?

It asks the real model (OpenRouter, the service's .env) for a ModelChatAnswer twice, and prints when
each piece shows up, in seconds from the start:
  A. with_structured_output(...).astream: what LangChain gives with no extra work.
  B. the raw token stream plus a partial JSON parser: we read the JSON while it is being written.

Run from services/packs:  uv run python learn/06_toy_streamed_output.py
"""

import asyncio
import json
import time

from langchain_core.utils.function_calling import convert_to_openai_tool
from langchain_core.utils.json import parse_partial_json

from packs.config import Settings
from packs.llm import openrouter_chat
from packs.models import ModelChatAnswer

PROMPT = (
    "The user learns Russian and knows Hebrew. They wrote: 'I start working at a bakery next week'. "
    "Answer with a short message in English and add 8 useful words (word in Russian, translation in "
    "Hebrew, english base form, level 1 to 3, a short reason). remove and known are empty, title null."
)


def clock(start: float) -> str:
    return f"{time.perf_counter() - start:5.2f}s"


# A. THE EASY WAY: LangChain's structured output has astream too. Does it stream partial answers,
#    or one finished object at the end? The number of chunks tells.
async def easy_way(settings: Settings) -> None:
    chain = openrouter_chat(settings, 0.3).with_structured_output(ModelChatAnswer, method="json_schema")
    start = time.perf_counter()
    chunks = 0
    async for answer in chain.astream(PROMPT):
        chunks += 1
        words = len(answer.add) if isinstance(answer, ModelChatAnswer) else "?"
        print(f"  {clock(start)}  chunk {chunks}: {type(answer).__name__} with {words} words")
    print(f"  A: {chunks} chunk(s)")


# B. THE TOKEN WAY: the model writes the JSON left to right, a few characters per token. We ask for
#    the same schema (response_format), take the raw text as it comes, and after every token parse
#    what we have so far. parse_partial_json closes the open strings and brackets for us:
#      '{"message": "Here are", "add": [{"word": "хлеб", "transl'
#    parses as {"message": "Here are", "add": [{"word": "хлеб", "transl": ...}]}.
async def token_way(settings: Settings) -> None:
    schema = convert_to_openai_tool(ModelChatAnswer)["function"]
    model = openrouter_chat(settings, 0.3).bind(
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "ModelChatAnswer", "schema": schema["parameters"], "strict": False},
        }
    )
    start = time.perf_counter()
    text = ""
    message_shown = 0
    done = 0  # words already printed
    async for chunk in model.astream(PROMPT):
        text += chunk.content if isinstance(chunk.content, str) else ""
        partial = parse_partial_json(text) if text else None
        if not isinstance(partial, dict):
            continue
        # The message grows a few letters at a time: print each new piece.
        message = partial.get("message") or ""
        if len(message) > message_shown:
            print(f"  {clock(start)}  message: …{message[message_shown:]!r}")
            message_shown = len(message)
        # A word is finished only when the next one starts: the last one may still be half written.
        words = partial.get("add") or []
        for word in words[done : max(done, len(words) - 1)]:
            print(f"  {clock(start)}  word {done + 1}: {word.get('word')} = {word.get('translation')}")
            done += 1
    # The stream ended: the last word is finished too.
    final = json.loads(text)
    for word in final.get("add", [])[done:]:
        done += 1
        print(f"  {clock(start)}  word {done}: {word.get('word')} = {word.get('translation')} (at the end)")
    print(f"  B: {done} words; the whole answer validates: {bool(ModelChatAnswer.model_validate(final))}")


async def main() -> None:
    settings = Settings()
    if not settings.openrouter_api_key:
        raise SystemExit("No OPENROUTER_API_KEY in services/packs/.env")
    print(f"Model: {settings.llm_model}\n\nA. with_structured_output(...).astream")
    await easy_way(settings)
    print("\nB. raw tokens + partial JSON")
    await token_way(settings)


asyncio.run(main())
