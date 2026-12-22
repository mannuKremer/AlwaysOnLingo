"""Tests run without network or keys: a fake model and a tiny catalog stand in for the real ones."""

import pytest
from fastapi.testclient import TestClient

from packs.catalog import Catalog, normalize
from packs.config import Settings, get_settings
from packs.deps import get_catalog, get_suggester
from packs.errors import ModelUnavailable
from packs.main import app
from packs.models import ModelAnswer, ModelWord, SuggestRequest
from packs.suggest import match_catalog, run_suggest
from packs.suggester import build_prompt

CATALOG = Catalog.from_json(
    {
        "version": 7,
        "languages": [
            {"code": "en", "englishName": "English"},
            {"code": "he", "englishName": "Hebrew"},
            {"code": "ru", "englishName": "Russian"},
        ],
        "concepts": [
            {
                "id": "office",
                "rank": 1,
                "level": 2,
                "category": "work",
                "forms": {
                    "en": {"text": "office"},
                    "he": {"text": "משרד"},
                    "ru": {"text": "офис", "transliterations": {"en": "ofis"}},
                },
            },
            {
                "id": "salary",
                "rank": 2,
                "level": 2,
                "category": "work",
                "forms": {"en": {"text": "salary"}, "he": {"text": "משכורת"}, "ru": {"text": "зарплата"}},
            },
        ],
    }
)


class FakeSuggester:
    model_name = "fake"

    def __init__(self, words: list[ModelWord]):
        self.words = words
        self.prompts: list[str] = []

    async def answer(self, prompt: str) -> ModelAnswer:
        self.prompts.append(prompt)
        return ModelAnswer(words=self.words)


def word(word: str, translation: str, english: str, level: int = 2) -> ModelWord:
    return ModelWord(word=word, translation=translation, english=english, level=level, reason="test")


@pytest.fixture
def client_with():
    def make(words: list[ModelWord], api_key: str = "") -> tuple[TestClient, FakeSuggester]:
        fake = FakeSuggester(words)
        app.dependency_overrides[get_catalog] = lambda: CATALOG
        app.dependency_overrides[get_suggester] = lambda: fake
        app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, packs_api_key=api_key)
        return TestClient(app), fake

    yield make
    app.dependency_overrides.clear()


def test_health():
    assert TestClient(app).get("/health").json() == {"status": "ok"}


def test_catalog_words_keep_the_verified_translation(client_with):
    client, _ = client_with([word("офис", "מישרד", "office"), word("стартап", "סטארטאפ", "startup")])
    body = client.post("/suggest", json={"text": "new job in Berlin", "target": "ru", "helper": "he"}).json()

    office, startup = body["words"]
    assert office == {
        "word": "офис",
        "translation": "משרד",
        "transliteration": None,
        "level": 2,
        "reason": "test",
        "concept_id": "office",
        "verified": True,
        "group": None,  # /suggest has no situations; the chat has
    }
    assert startup["verified"] is False and startup["concept_id"] is None
    assert (body["from_catalog"], body["generated"], body["model"]) == (1, 1, "fake")


def test_found_by_english_when_the_target_form_differs(client_with):
    client, _ = client_with([word("заработная плата", "שכר", "salary")])
    body = client.post("/suggest", json={"text": "money at work", "target": "ru", "helper": "he"}).json()
    assert body["words"][0]["concept_id"] == "salary"
    assert body["words"][0]["word"] == "зарплата"


def test_duplicates_are_removed_and_count_is_respected(client_with):
    client, _ = client_with(
        [word("офис", "x", "office"), word("Офис", "y", "office")]
        + [word(f"слово{i}", "מילה", f"word{i}") for i in range(10)]
    )
    body = client.post(
        "/suggest", json={"text": "anything", "target": "ru", "helper": "he", "count": 5}
    ).json()
    assert len(body["words"]) == 5
    assert [w["concept_id"] for w in body["words"]].count("office") == 1


def test_transliteration_follows_the_helper_language(client_with):
    client, _ = client_with([word("офис", "office", "office")])
    body = client.post("/suggest", json={"text": "work words", "target": "ru", "helper": "en"}).json()
    assert body["words"][0]["transliteration"] == "ofis"


def test_unknown_or_equal_languages_are_rejected(client_with):
    client, _ = client_with([])
    assert client.post("/suggest", json={"text": "abc", "target": "xx", "helper": "he"}).status_code == 422
    assert client.post("/suggest", json={"text": "abc", "target": "he", "helper": "he"}).status_code == 422


def test_api_key_is_required_when_configured(client_with):
    client, _ = client_with([], api_key="secret")
    request = {"text": "abc", "target": "ru", "helper": "he"}
    assert client.post("/suggest", json=request).status_code == 401
    assert client.post("/suggest", json=request, headers={"X-API-Key": "secret"}).status_code == 200


def test_prompt_names_languages_and_level(client_with):
    client, fake = client_with([])
    client.post("/suggest", json={"text": "my trip", "target": "ru", "helper": "he", "level": 1, "count": 12})
    prompt = fake.prompts[0]
    assert "learn vocabulary in Russian" in prompt and "already know Hebrew" in prompt
    assert "the 12 words" in prompt and "basic level" in prompt and "my trip" in prompt


# The same English word in two concepts: the more common one (lower rank) has only English and Hebrew,
# like a psychometric word; the other has Russian too, like an everyday word.
SHARED_FORM = Catalog.from_json(
    {
        "languages": [{"code": "en", "englishName": "English"}, {"code": "he", "englishName": "Hebrew"}],
        "concepts": [
            {"id": "address", "rank": 1, "forms": {"en": {"text": "address"}, "he": {"text": "כתובת"}}},
            {
                "id": "address_everyday",
                "rank": 2,
                "level": 1,
                "forms": {"en": {"text": "address"}, "he": {"text": "כתובת"}, "ru": {"text": "адрес"}},
            },
        ],
    }
)


def test_find_skips_a_concept_without_the_track_languages():
    assert SHARED_FORM.find("en", "Address").id == "address"
    assert SHARED_FORM.find("en", "address", having=("en", "ru")).id == "address_everyday"
    assert SHARED_FORM.find("en", "address", having=("en", "it")) is None


@pytest.mark.parametrize(
    ("target", "helper", "candidate"),
    [
        ("ru", "he", word("адрес", "כתובת", "address")),  # found by the target form
        ("ru", "he", word("местожительство", "כתובת", "address")),  # found by the English form
        ("en", "ru", word("address", "адрес", "address")),  # the target form is shared by both concepts
    ],
)
def test_a_shared_form_still_matches_the_concept_with_both_languages(target, helper, candidate):
    [matched] = match_catalog([candidate], SHARED_FORM, target, helper)
    assert matched.verified and matched.concept_id == "address_everyday"


def test_normalize_ignores_case_and_marks():
    assert normalize(" Café ") == normalize("cafe")
    assert normalize("שָׁלוֹם") == normalize("שלום")


def test_prompt_without_level_asks_for_a_rating():
    assert "rate each one" in build_prompt("t", "Russian", "Hebrew", None, 10)


def test_prompt_asks_for_reasons_in_the_interface_language():
    assert 'the language whose code is "he"' in build_prompt("t", "Russian", "Hebrew", 1, 10, "he")
    assert 'the language whose code is "en"' in build_prompt("t", "Russian", "Hebrew", 1, 10)


@pytest.mark.anyio
async def test_run_suggest_passes_the_locale_to_the_prompt():
    prompts: list[str] = []

    class Recording:
        model_name = "recording"

        async def answer(self, prompt: str) -> ModelAnswer:
            prompts.append(prompt)
            return ModelAnswer(words=[])

    request = SuggestRequest(text="a cafe in Rome", target="it", helper="he", locale="ru")
    await run_suggest(request, CATALOG, Recording())
    assert 'the language whose code is "ru"' in prompts[0]


class FailingSuggester:
    model_name = "busy-model"

    async def answer(self, prompt: str) -> ModelAnswer:
        raise RuntimeError("503 UNAVAILABLE")


def test_model_failure_is_a_503_not_a_500():
    app.dependency_overrides[get_catalog] = lambda: CATALOG
    app.dependency_overrides[get_suggester] = lambda: FailingSuggester()
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None)
    try:
        response = TestClient(app).post("/suggest", json={"text": "abc", "target": "ru", "helper": "he"})
        assert response.status_code == 503
        assert "busy-model" in response.json()["detail"]
        assert response.json()["problem"] == "failed"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_the_logic_raises_its_own_error_not_an_http_one():
    # The eval calls run_suggest without a server; a busy model must not look like an HTTP answer there.
    request = SuggestRequest(text="new job", target="ru", helper="he")
    with pytest.raises(ModelUnavailable, match="busy-model"):
        await run_suggest(request, CATALOG, FailingSuggester())
