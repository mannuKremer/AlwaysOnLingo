"""Turns a recording into the text that was said in it, with a speech model on OpenRouter. No HTTP of our
own here: the route checks the form and counts the quota.

The model gets a hint: which languages to expect. Without it a short mixed sentence may come back in the
wrong language altogether (specs/001-voice-input/research.md).
"""

import asyncio
import logging
import time
from dataclasses import dataclass
from typing import Protocol

import httpx

from .catalog import Catalog
from .config import Settings
from .errors import ModelUnavailable, ProviderBusy
from .llm import OPENROUTER_BASE_URL

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Recording:
    audio: bytes
    format: str  # how the speech model calls the type of audio: 'webm', 'm4a' or 'ogg'


class Transcriber(Protocol):
    model_name: str

    async def transcribe(self, recording: Recording, hint: str) -> str:
        """The text that was said; empty when nothing was heard."""
        ...


def write_hint(catalog: Catalog, target: str, helper: str, locale: str) -> str:
    """What to expect in the speech. It names every language of the user's settings and prefers none: the
    site can be in English while the user speaks Hebrew and learns Italian."""
    learned = catalog.languages[target]
    # A locale may carry a region (en-US), and may be a language the catalog does not have.
    interface = catalog.languages.get(locale.partition("-")[0])
    # dict.fromkeys drops the repeated names and keeps the order.
    names = dict.fromkeys([catalog.languages[helper], interface])
    spoken = " or ".join(name for name in names if name and name != learned)
    return f"A person who learns {learned} asks for words. They speak {spoken} and mix in {learned} words."


async def run_transcription(recording: Recording, hint: str, transcriber: Transcriber) -> str:
    """The text of the recording. The log says how it went, never what was said."""
    started = time.perf_counter()
    result = "failed"
    try:
        text = (await transcriber.transcribe(recording, hint)).strip()
        result = "text" if text else "nothing heard"
        return text
    except Exception as error:
        unavailable = ModelUnavailable(transcriber.model_name, error)
        result = unavailable.problem
        raise unavailable from error
    finally:
        logger.info(
            "Transcription by %s: %s bytes of %s, %.1f s, %s",
            transcriber.model_name,
            len(recording.audio),
            recording.format,
            time.perf_counter() - started,
            result,
        )


class OpenRouterTranscriber:
    """OpenRouter's speech to text endpoint. LangChain has no client for it, so this is a plain request."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient | None = None):
        self.model_name = settings.transcription_model
        self._timeout = settings.transcription_timeout_seconds
        self._client = client or httpx.AsyncClient(timeout=self._timeout)
        self._headers = {
            "Authorization": f"Bearer {settings.openrouter_api_key}",
            "HTTP-Referer": settings.openrouter_app_url,
            "X-OpenRouter-Title": settings.openrouter_app_title,
        }

    async def transcribe(self, recording: Recording, hint: str) -> str:
        # The model reads the type of audio from the file's name.
        files = {"file": (f"recording.{recording.format}", recording.audio)}
        fields = {"model": self.model_name, "prompt": hint}
        # The client's limit counts each wait on its own; this one counts the whole request.
        async with asyncio.timeout(self._timeout):
            response = await self._client.post(
                f"{OPENROUTER_BASE_URL}/audio/transcriptions",
                data=fields,
                files=files,
                headers=self._headers,
            )
        # 402 is also how OpenRouter says that too many requests run at once, and that passes by itself.
        if response.status_code == 402 and "in_flight_budget_exhausted" in response.text:
            raise ProviderBusy("too many requests at once")
        response.raise_for_status()
        text = response.json().get("text")
        if not isinstance(text, str):
            raise ValueError("The speech model answered without a text")
        return text


def build_transcriber(settings: Settings) -> Transcriber:
    if not settings.openrouter_api_key:
        raise ValueError("No speech model configured: set OPENROUTER_API_KEY")
    return OpenRouterTranscriber(settings)
