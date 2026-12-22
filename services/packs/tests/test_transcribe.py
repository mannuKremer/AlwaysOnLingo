"""POST /transcriptions: what the form accepts, with a fake transcriber."""

import pytest
from fastapi.testclient import TestClient
from test_suggest import CATALOG

from packs.config import Settings, get_settings
from packs.deps import get_catalog, get_transcriber
from packs.main import app
from packs.routes.transcriptions import MAX_RECORDING_BYTES
from packs.transcribe import Recording

LANGUAGES = {"locale": "he", "target": "ru", "helper": "he"}


class FakeTranscriber:
    def __init__(self, text: str):
        self.text = text
        self.recordings: list[Recording] = []

    async def transcribe(self, recording: Recording) -> str:
        self.recordings.append(recording)
        return self.text


@pytest.fixture
def transcriber():
    return FakeTranscriber("שלום")


@pytest.fixture
def client(transcriber):
    app.dependency_overrides[get_catalog] = lambda: CATALOG
    app.dependency_overrides[get_transcriber] = lambda: transcriber
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None)
    yield TestClient(app)
    app.dependency_overrides.clear()


def send(client: TestClient, audio: bytes = b"sound", media_type: str = "audio/webm", **languages):
    files = {"audio": ("voice", audio, media_type)}
    return client.post("/transcriptions", data=LANGUAGES | languages, files=files)


@pytest.mark.parametrize(
    ("media_type", "format"),
    [
        ("audio/webm", "webm"),
        ("audio/webm;codecs=opus", "webm"),
        ("audio/mp4", "m4a"),
        ("audio/x-m4a", "m4a"),
        ("audio/ogg; codecs=opus", "ogg"),
    ],
)
def test_a_recording_reaches_the_transcriber_as_it_was_sent(client, transcriber, media_type, format):
    response = send(client, b"\x00\xffsound", media_type)
    assert response.status_code == 200
    assert response.json() == {"text": "שלום"}
    assert transcriber.recordings == [Recording(audio=b"\x00\xffsound", format=format)]


@pytest.mark.parametrize(
    ("change", "status"),
    [
        ({"media_type": "text/plain"}, 415),
        ({"audio": b""}, 422),
        ({"audio": b"x" * (MAX_RECORDING_BYTES + 1)}, 413),
        ({"target": "xx"}, 422),
        ({"target": "he"}, 422),  # the same as the helper
        ({"locale": "x"}, 422),
    ],
)
def test_a_bad_form_never_reaches_the_transcriber(client, transcriber, change, status):
    assert send(client, **change).status_code == status
    assert transcriber.recordings == []


def test_the_largest_recording_is_accepted(client):
    assert send(client, b"x" * MAX_RECORDING_BYTES).status_code == 200


def test_a_request_without_a_file_is_refused(client):
    assert client.post("/transcriptions", data=LANGUAGES).status_code == 422


def test_a_stranger_is_refused(client, transcriber):
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, packs_api_key="k")
    assert send(client).status_code == 401
    assert transcriber.recordings == []
