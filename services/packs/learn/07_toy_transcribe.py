"""The smallest speech to text: one recording in, its text out, with or without a hint.

Run from services/packs:
  uv run python learn/07_toy_transcribe.py recording.m4a
  uv run python learn/07_toy_transcribe.py recording.m4a --language he
  uv run python learn/07_toy_transcribe.py recording.m4a --language he --prompt "They mix in Italian words."

It needs OPENROUTER_API_KEY in .env, and sends the recording to OpenRouter. The hint has two parts:
language, the main language of the speech, and prompt, a sentence about what to expect in it. Without
them the model decides by itself what it hears.
"""

import argparse
import base64
import time
from pathlib import Path

import httpx

from packs.config import get_settings
from packs.llm import OPENROUTER_BASE_URL


def transcribe(recording: Path, model: str, language: str | None, prompt: str | None) -> dict:
    # JSON holds only text, so the bytes of the recording travel as base64: letters, a third longer.
    audio = {
        "data": base64.b64encode(recording.read_bytes()).decode(),
        "format": recording.suffix.removeprefix("."),
    }
    hint = {"language": language, "prompt": prompt}
    response = httpx.post(
        f"{OPENROUTER_BASE_URL}/audio/transcriptions",
        headers={"Authorization": f"Bearer {get_settings().openrouter_api_key}"},
        json={"model": model, "input_audio": audio} | {k: v for k, v in hint.items() if v},
        timeout=60,
    )
    if response.is_error:
        raise SystemExit(f"{response.status_code}: {response.text}")
    return response.json()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Turns one recording into text.")
    parser.add_argument("recording", type=Path)
    parser.add_argument("--language", help="the main language of the speech, two letters: he")
    parser.add_argument("--prompt", help="a sentence about what to expect in the speech")
    parser.add_argument("--model", default="openai/gpt-transcribe")
    args = parser.parse_args()

    started = time.perf_counter()
    answer = transcribe(args.recording, args.model, args.language, args.prompt)
    print(f"{answer['text'] or '(nothing was heard)'}   [{time.perf_counter() - started:.1f}s]")
