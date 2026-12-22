"""The look designer: contrast arithmetic, corrections, the schema, and POST /look with a fake model."""

import random

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from test_access import FakeStore

from packs.access import get_access_store
from packs.config import Settings, get_settings
from packs.deps import get_designer
from packs.look import BLACK, CONTROL, TEXT, WHITE, build_look_prompt, contrast, ensure_contrast, readable
from packs.main import app
from packs.models import Look, LookTurn, ModelLookAnswer, Palette

# The web app's light colors, with a deeper magenta: today's #c04fd8 under white text is 3.9, below 4.5.
LIGHT = dict(
    paper="#f4f2ff",
    surface="#ffffff",
    line="#e3e0f5",
    ink="#1d1745",
    muted="#6f6a92",
    accent="#5b4cf0",
    accent_soft="#e9e6ff",
    magenta="#9c3bb4",
)


def model_answer(light: dict = LIGHT, dark: dict | None = None, **look) -> ModelLookAnswer:
    dark = dark or {k: v for k, v in LIGHT.items()} | dict(paper="#110e2b", surface="#1b1740", ink="#efedff")
    return ModelLookAnswer.model_validate(
        {
            "look": {
                "name": "Falafel",
                "light": light,
                "dark": dark,
                "pattern": "bubbles",
                "corners": "round",
            }
            | look,
            "message": "Golden brown with bubbles.",
        }
    )


def random_color(rng: random.Random) -> str:
    return f"#{rng.randrange(0x1000000):06x}"


def readable_pairs(p: Palette) -> list[tuple[str, str]]:
    return [
        (p.ink, p.paper),
        (p.ink, p.surface),
        (p.ink, p.accent_soft),
        (p.muted, p.paper),
        (p.muted, p.surface),
        (p.accent, p.surface),
        (p.accent, p.accent_soft),
        (p.on_accent, p.accent),
        (p.on_accent, p.magenta),
        (p.mint, p.surface),
        (p.ember, p.surface),
    ]


def test_contrast_known_values():
    assert contrast(BLACK, WHITE) == pytest.approx(21)
    assert contrast(WHITE, BLACK) == pytest.approx(21)
    assert contrast("#777777", "#777777") == pytest.approx(1)
    # A well known pair: #767676 on white is the lightest grey that passes AA.
    assert contrast("#767676", WHITE) == pytest.approx(4.54, abs=0.01)


def test_a_readable_palette_comes_back_untouched():
    # The model's colors stay as they are; mint, ember and edge are always the service's own.
    fixed, adjusted = ensure_contrast(Palette(**LIGHT))
    assert adjusted == []
    assert {name: getattr(fixed, name) for name in LIGHT} == LIGHT


def test_grey_on_grey_gets_corrected():
    palette = Palette(**(LIGHT | {"paper": "#888888", "ink": "#777777"}))
    fixed, adjusted = ensure_contrast(palette)
    assert "ink" in adjusted
    assert contrast(fixed.ink, fixed.paper) >= TEXT


def test_text_on_accent_takes_the_side_away_from_the_text():
    light, _ = ensure_contrast(Palette(**LIGHT))
    dark, _ = ensure_contrast(Palette(**(LIGHT | {"paper": "#110e2b", "surface": "#1b1740"})))
    assert light.on_accent == WHITE
    assert dark.on_accent == BLACK


def test_any_palette_becomes_readable():
    rng = random.Random(7)
    for _ in range(500):
        palette = Palette(**{name: random_color(rng) for name in LIGHT})
        fixed, _ = ensure_contrast(palette)
        for text, background in readable_pairs(fixed):
            assert contrast(text, background) >= TEXT, (palette, fixed)
        assert contrast(fixed.edge, fixed.paper) >= CONTROL
        assert contrast(fixed.edge, fixed.surface) >= CONTROL


def test_readable_names_the_mode():
    look = Look.model_validate(
        model_answer(dark=LIGHT | {"paper": "#111111", "ink": "#222222"}).look.model_dump()
    )
    _, adjusted = readable(look)
    assert "dark.ink" in adjusted
    assert not any(name.startswith("light.") for name in adjusted)


@pytest.mark.parametrize("motif", ["🧆", "👍🏽", "👨‍👩‍👧", None, ""])
def test_motif_accepts_one_emoji_or_none(motif):
    look = Look.model_validate(model_answer(motif=motif).look.model_dump())
    assert look.motif == (motif or None)


@pytest.mark.parametrize("motif", ["🧆🧆", "falafel", "a"])
def test_motif_rejects_anything_else(motif):
    with pytest.raises(ValidationError):
        Look.model_validate(model_answer(motif=motif).look.model_dump())


def test_colors_must_be_hex():
    with pytest.raises(ValidationError):
        Palette(**(LIGHT | {"ink": "darkblue"}))


def test_prompt_carries_the_current_look_history_and_locale():
    current = Look.model_validate(model_answer(motif="🧆").look.model_dump())
    prompt = build_look_prompt("a bit darker", current, [LookTurn(role="user", text="falafel in oil")], "he")
    assert "a bit darker" in prompt
    assert "🧆" in prompt
    assert "user: falafel in oil" in prompt
    assert '"he"' in prompt
    assert "Never refuse" in prompt


# --- POST /look ---


class FakeDesigner:
    model_name = "fake"

    def __init__(self, answers: list):
        self.answers = answers
        self.prompts: list[str] = []

    async def answer(self, prompt: str) -> ModelLookAnswer:
        self.prompts.append(prompt)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


@pytest.fixture
def client_with():
    def make(answers: list, store: FakeStore | None = None) -> tuple[TestClient, FakeDesigner]:
        designer = FakeDesigner(answers)
        app.dependency_overrides[get_designer] = lambda: designer
        app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, packs_api_key="")
        app.dependency_overrides[get_access_store] = lambda: store
        return TestClient(app), designer

    yield make
    app.dependency_overrides.clear()


def test_look_answers_a_readable_look(client_with):
    client, _ = client_with([model_answer(light=LIGHT | {"ink": "#eeeeee"}, motif="🧆")])
    response = client.post("/look", json={"text": "falafel in deep oil"})
    assert response.status_code == 200
    body = response.json()
    assert body["look"]["motif"] == "🧆"
    assert body["message"] == "Golden brown with bubbles."
    assert "light.ink" in body["adjusted"]
    assert contrast(body["look"]["light"]["ink"], body["look"]["light"]["paper"]) >= TEXT


def test_look_also_answers_under_api(client_with):
    client, _ = client_with([model_answer()])
    assert client.post("/api/look", json={"text": "sea"}).status_code == 200


def test_nothing_to_design_is_a_question_without_a_look(client_with):
    question = ModelLookAnswer(look=None, message="Nice to meet you! A place, a food or a mood?")
    client, designer = client_with([question])
    response = client.post("/look", json={"text": "Mannu Kremer"})
    assert response.status_code == 200
    assert response.json() == {
        "look": None,
        "message": "Nice to meet you! A place, a food or a mood?",
        "adjusted": [],
        "model": "fake",
    }
    assert len(designer.prompts) == 1


def test_the_prompt_asks_instead_of_inventing_a_link():
    prompt = build_look_prompt("Mannu Kremer", None, [], "he")
    flat = " ".join(prompt.split())
    assert "look null" in flat
    assert "Never invent a link" in flat


def test_an_invalid_answer_is_retried_once(client_with):
    client, designer = client_with([model_answer(motif="not an emoji"), model_answer()])
    response = client.post("/look", json={"text": "sea"})
    assert response.status_code == 200
    assert len(designer.prompts) == 2


def test_two_failures_are_a_503_and_the_quota_is_refunded(client_with):
    store = FakeStore(invited=set())
    client, _ = client_with(
        [RuntimeError("503 UNAVAILABLE"), model_answer(light=LIGHT | {"ink": "x"})], store
    )
    # Without SUPABASE_URL the caller is local and not counted, so count through the API key path.
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, packs_api_key="k", supabase_url="https://p.supabase.test"
    )
    response = client.post("/look", json={"text": "sea"}, headers={"X-API-Key": "k"})
    assert response.status_code == 503
    # The last try answered colors that are not colors: an answer we could not use, not a busy model.
    assert response.json()["problem"] == "unusable_answer"
    assert store.charged and store.refunded == ["app:ios"]


def test_the_request_is_validated(client_with):
    client, _ = client_with([model_answer()])
    assert client.post("/look", json={"text": "x"}).status_code == 422
    too_long = [{"role": "user", "text": "a"}] * 7
    assert client.post("/look", json={"text": "sea", "history": too_long}).status_code == 422


def test_meaning_colors_keep_their_hue_and_become_readable_on_a_white_card():
    look = Look.model_validate(model_answer().look.model_dump())
    fixed, _ = readable(look)
    assert contrast(fixed.light.mint, fixed.light.surface) >= TEXT
    assert contrast(fixed.light.ember, fixed.light.surface) >= TEXT
    # Still green and still orange: only the lightness moved.
    assert fixed.light.mint[3:5] > fixed.light.mint[1:3] and fixed.light.mint[3:5] > fixed.light.mint[5:7]
    assert fixed.light.ember[1:3] > fixed.light.ember[3:5] > fixed.light.ember[5:7]


def test_a_field_border_is_visible_while_line_stays_soft():
    fixed, _ = ensure_contrast(Palette(**LIGHT))
    assert fixed.line == LIGHT["line"]
    assert contrast(fixed.edge, fixed.paper) >= CONTROL
