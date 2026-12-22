"""How a file travels over HTTP: the same recording as multipart and as base64 in JSON.

Run from services/packs:  uv run python learn/08_toy_multipart.py [recording]
Nothing is sent. The requests are only built and printed, so it needs no key and no server.
"""

import base64
import sys
from pathlib import Path

import httpx

URL = "http://localhost:8001/transcriptions"
SETTINGS = {"locale": "he", "target": "it", "helper": "he"}


def as_multipart(audio: bytes) -> httpx.Request:
    # A file is a name, its bytes and its type. The settings travel beside it as ordinary fields.
    return httpx.Request("POST", URL, data=SETTINGS, files={"audio": ("voice.webm", audio, "audio/webm")})


def as_json(audio: bytes) -> httpx.Request:
    return httpx.Request("POST", URL, json={**SETTINGS, "audio": base64.b64encode(audio).decode()})


def show(title: str, request: httpx.Request) -> None:
    print(f"\n===== {title} =====")
    print(f"Content-Type: {request.headers['content-type']}")
    print(f"Content-Length: {request.headers['content-length']}\n")
    print(request.read().decode(errors="replace"))


if __name__ == "__main__":
    tiny = b"<the bytes of the recording>"  # stands for the audio, so the request can be read
    show("multipart", as_multipart(tiny))
    show("base64 in JSON", as_json(tiny))

    if len(sys.argv) > 1:
        audio = Path(sys.argv[1]).read_bytes()
        print(f"\n===== the size of {Path(sys.argv[1]).name}: {len(audio):,} bytes =====")
        print(f"multipart:      {len(as_multipart(audio).read()):,}")
        print(f"base64 in JSON: {len(as_json(audio).read()):,}")
