"""Turns a recording into the text that was said in it. No HTTP here: the route checks the form."""

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Recording:
    audio: bytes
    format: str  # how the speech model calls the type of audio: 'webm', 'm4a' or 'ogg'


class Transcriber(Protocol):
    async def transcribe(self, recording: Recording) -> str:
        """The text that was said; empty when nothing was heard."""
        ...


class FixedTranscriber:
    """Stands in for the speech model until it is connected: every recording says the same."""

    async def transcribe(self, recording: Recording) -> str:
        return f"I received {len(recording.audio):,} bytes of {recording.format}."
