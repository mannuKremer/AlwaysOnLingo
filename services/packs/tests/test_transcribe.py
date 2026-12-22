"""POST /transcriptions: the form, the hint, the quota and the failures, without any network."""

import logging

import httpx
import pytest
from fastapi.testclient import TestClient
from test_access import FakeStore
from test_suggest import CATALOG

from packs.access import get_access_store
from packs.catalog import Catalog
from packs.config import Settings, get_settings
from packs.deps import get_catalog, get_transcriber
from packs.errors import ModelUnavailable
from packs.main import app
from packs.routes.transcriptions import MAX_RECORDING_BYTES
from packs.transcribe import OpenRouterTranscriber, Recording, run_transcription, write_hint

LANGUAGES = {"locale": "he", "target": "ru", "helper": "he"}


class FakeTranscriber:
    model_name = "fake-speech"

    def __init__(self, answer: str | Exception):
        self.answer = answer
        self.recordings: list[Recording] = []
        self.hints: list[str] = []

    async def transcribe(self, recording: Recording, hint: str) -> str:
        self.recordings.append(recording)
        self.hints.append(hint)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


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


# The hint: every language of the settings, each once, and none preferred.

LANGUAGE_NAMES = Catalog([], {"en": "English", "he": "Hebrew", "it": "Italian", "tlh": "Klingon"}, 1)


@pytest.mark.parametrize(
    ("target", "helper", "locale", "spoken", "learned"),
    [
        ("it", "he", "en", "Hebrew or English", "Italian"),  # the site is not in the language spoken
        ("it", "he", "en-US", "Hebrew or English", "Italian"),
        ("it", "he", "he", "Hebrew", "Italian"),
        ("it", "he", "it", "Hebrew", "Italian"),  # the site is in the language being learned
        ("it", "he", "xx", "Hebrew", "Italian"),  # the catalog does not have the site's language
        ("tlh", "it", "en", "Italian or English", "Klingon"),  # a new language needs no code
    ],
)
def test_the_hint_names_each_language_once(target, helper, locale, spoken, learned):
    assert write_hint(LANGUAGE_NAMES, target, helper, locale) == (
        f"A person who learns {learned} asks for words. They speak {spoken} and mix in {learned} words."
    )


def test_the_route_sends_the_hint_of_the_users_languages(client, transcriber):
    send(client)
    assert transcriber.hints == [write_hint(CATALOG, "ru", "he", "he")]


# The quota: counted once, and given back when there is no text.


@pytest.fixture
def store(client):
    """A caller with a daily limit: the iPhone key."""
    store = FakeStore(invited=set())
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, packs_api_key="k")
    app.dependency_overrides[get_access_store] = lambda: store
    client.headers["X-API-Key"] = "k"
    return store


def test_a_recording_with_text_counts_as_one_request(client, store):
    assert send(client).status_code == 200
    assert len(store.charged) == 1 and store.refunded == []


def test_silence_is_an_empty_text_and_does_not_count(client, store, transcriber):
    transcriber.answer = " \n"
    response = send(client)
    assert (response.status_code, response.json()) == (200, {"text": ""})
    assert store.refunded == ["app:ios"]


def test_a_failure_says_what_happened_and_does_not_count(client, store, transcriber):
    transcriber.answer = TimeoutError()
    response = send(client)
    assert (response.status_code, response.json()["problem"]) == (503, "timeout")
    assert store.refunded == ["app:ios"]


def test_a_bad_form_does_not_count(client, store):
    assert send(client, target="xx").status_code == 422
    assert not store.charged


def test_without_a_key_there_is_no_speech_model(client):
    del app.dependency_overrides[get_transcriber]
    assert send(client).status_code == 503


# The log.


@pytest.mark.anyio
async def test_the_log_says_how_it_went_and_never_what_was_said(caplog):
    caplog.set_level(logging.INFO, logger="packs.transcribe")
    await run_transcription(Recording(b"sound", "webm"), "hint", FakeTranscriber("a secret"))
    assert "fake-speech: 5 bytes of webm" in caplog.text and caplog.text.strip().endswith("text")
    assert "secret" not in caplog.text


# The request to OpenRouter.


def openrouter(answer) -> OpenRouterTranscriber:
    settings = Settings(_env_file=None, openrouter_api_key="key", transcription_model="speech")
    return OpenRouterTranscriber(settings, httpx.AsyncClient(transport=httpx.MockTransport(answer)))


@pytest.mark.anyio
async def test_openrouter_gets_the_sound_and_the_hint_without_a_language():
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"text": "ciao"})

    assert await openrouter(answer).transcribe(Recording(b"\x00\xff", "webm"), "a hint") == "ciao"
    assert seen[0].headers["Authorization"] == "Bearer key"
    assert seen[0].headers["Content-Type"].startswith("multipart/form-data")
    body = seen[0].content
    assert b'filename="recording.webm"' in body and b"\x00\xff" in body
    assert b'name="model"\r\n\r\nspeech' in body and b'name="prompt"\r\n\r\na hint' in body
    assert b'name="language"' not in body


@pytest.mark.parametrize(
    ("status", "body", "problem"),
    [
        (429, {}, "busy"),
        (402, {"error": {"metadata": {"reason": "in_flight_budget_exhausted"}}}, "busy"),
        (402, {"error": {"message": "Insufficient credits"}}, "failed"),
        (500, {}, "failed"),
        (200, {"no": "text"}, "unusable_answer"),
    ],
)
@pytest.mark.anyio
async def test_openrouters_failures_have_a_name(status, body, problem):
    transcriber = openrouter(lambda _: httpx.Response(status, json=body))
    with pytest.raises(ModelUnavailable) as raised:
        await run_transcription(Recording(b"sound", "webm"), "hint", transcriber)
    assert raised.value.problem == problem
