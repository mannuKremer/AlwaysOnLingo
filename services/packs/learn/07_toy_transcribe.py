"""The smallest speech to text: one recording in, its text out.

Run from services/packs:  uv run python learn/07_toy_transcribe.py recording.wav [language] [model]
It needs OPENROUTER_API_KEY in .env. The language is a two letter code ("he"); without one, or with
"auto", the model decides by itself which language it hears.
"""

import base64
import sys
import time
from pathlib import Path

import httpx

from packs.config import get_settings
from packs.llm import OPENROUTER_BASE_URL

DEFAULT_MODEL = "openai/whisper-large-v3-turbo"


def transcribe(recording: Path, language: str | None, model: str) -> dict:
    # JSON holds only text, so the bytes of the recording travel as base64: letters, a third longer.
    audio = {
        "data": base64.b64encode(recording.read_bytes()).decode(),
        "format": recording.suffix.removeprefix("."),
    }
    body = {"model": model, "input_audio": audio}
    if language:
        body["language"] = language
    response = httpx.post(
        f"{OPENROUTER_BASE_URL}/audio/transcriptions",
        headers={"Authorization": f"Bearer {get_settings().openrouter_api_key}"},
        json=body,
        timeout=60,
    )
    if response.is_error:
        raise SystemExit(f"{response.status_code}: {response.text}")
    return response.json()


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    recording = Path(sys.argv[1])
    language = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None
    model = sys.argv[3] if len(sys.argv) > 3 else DEFAULT_MODEL

    started = time.perf_counter()
    answer = transcribe(recording, language, model)
    print(f"{model}, language: {language or 'auto'}, {time.perf_counter() - started:.1f}s")
    print(f"text:  {answer['text']!r}")
    print(f"usage: {answer.get('usage')}")
