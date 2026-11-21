"""Designs how the web app looks from what the user writes, and keeps every look readable.

The model chooses the mood (colors, a pattern, one emoji); the code does the arithmetic. Contrast is a
formula, and a model only estimates formulas, so every palette is checked and corrected here before it
leaves the service, whatever the model answered.
"""

import colorsys
from typing import Protocol

from langsmith import traceable

from .config import Settings
from .errors import ModelUnavailable
from .llm import openrouter_chat, uses_openrouter
from .models import PALETTE_COLORS, Look, LookRequest, LookResponse, LookTurn, ModelLookAnswer, Palette
from .tracing import request_only

BLACK = "#000000"
WHITE = "#ffffff"
TEXT = 4.5  # WCAG AA for normal text
CONTROL = 3.0  # WCAG AA for the boundary of a control, like a text field

# The meaning colors of the web app (styles.css): the catalog seal and the generated sparkles. Their hue is
# fixed in every look; only their lightness is corrected against the look's cards.
MEANING = {"light": {"mint": "#2fc99a", "ember": "#e8743b"}, "dark": {"mint": "#45dcae", "ember": "#f39360"}}
STEP = 0.01  # how far one correction step moves the lightness (0 to 1)


def _rgb(color: str) -> tuple[float, float, float]:
    value = color.lstrip("#")
    return (int(value[0:2], 16) / 255, int(value[2:4], 16) / 255, int(value[4:6], 16) / 255)


def _hex(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{round(max(0.0, min(1.0, c)) * 255):02x}" for c in rgb)


def relative_luminance(color: str) -> float:
    """WCAG 2 relative luminance: 0 for black, 1 for white."""

    def linear(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (linear(c) for c in _rgb(color))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: str, b: str) -> float:
    """WCAG 2 contrast ratio, from 1 (the same) to 21 (black on white)."""
    high, low = sorted((relative_luminance(a), relative_luminance(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def _move_until(color: str, extreme: str, passes) -> str:
    """Moves the lightness toward white or black in small steps, keeping hue and saturation, until the
    color passes. At lightness 0 or 1 the color is exactly black or white, so the loop always ends."""
    h, lightness, s = colorsys.rgb_to_hls(*_rgb(color))
    step = STEP if extreme == WHITE else -STEP
    while not passes(color) and 0.0 < lightness < 1.0:
        lightness = max(0.0, min(1.0, lightness + step))
        color = _hex(colorsys.hls_to_rgb(h, lightness, s))
    return color


def ensure_contrast(palette: Palette) -> tuple[Palette, list[str]]:
    """Returns a palette where every pair the interface really draws is readable, and the names of the
    colors that had to change. A palette that already passes comes back untouched.

    The order makes it always solvable: text goes to one side (dark text on a light paper, or light on
    dark), so first every background is pushed far enough from that side, then each text color is moved
    toward it until it passes; at the very end a text color is pure black or white, which passes."""
    colors = palette.model_dump()
    # Dark text when black reads better than white on the paper; text on accent is the other side.
    text_side = BLACK if contrast(colors["paper"], BLACK) >= contrast(colors["paper"], WHITE) else WHITE
    other_side = WHITE if text_side == BLACK else BLACK
    colors["on_accent"] = other_side

    def fix(name: str, extreme: str, against: list[str]) -> None:
        colors[name] = _move_until(
            colors[name], extreme, lambda c: all(contrast(c, colors[o]) >= TEXT for o in against)
        )

    # Backgrounds, away from the text side, until text at its extreme would pass on them.
    for background in ("paper", "surface", "accent_soft"):
        colors[background] = _move_until(
            colors[background], other_side, lambda c: contrast(c, text_side) >= TEXT
        )
    fix("ink", text_side, ["paper", "surface", "accent_soft"])  # text, menu items on hover
    fix("muted", text_side, ["paper", "surface"])  # secondary text
    # Accent is text on surface (the translation) and on accent_soft (the settings chip),
    # and a background under on_accent (buttons, the user's bubble).
    fix("accent", text_side, ["surface", "accent_soft", "on_accent"])
    fix("magenta", text_side, ["on_accent"])  # the end of the gradient under on_accent
    fix("mint", text_side, ["surface"])  # "Catalog" on a word card
    fix("ember", text_side, ["surface"])  # "Generated" on a word card
    # Text fields: a soft line is fine for dividers, but the border of a field must be seen.
    colors["edge"] = _move_until(
        colors["line"],
        text_side,
        lambda c: contrast(c, colors["paper"]) >= CONTROL and contrast(c, colors["surface"]) >= CONTROL,
    )

    fixed = Palette(**colors)
    adjusted = [name for name in PALETTE_COLORS if getattr(fixed, name) != getattr(palette, name).lower()]
    return fixed, adjusted


def readable(look: Look) -> tuple[Look, list[str]]:
    """Both palettes of a look, corrected; the names say which mode, e.g. 'dark.muted'."""
    light, light_changes = ensure_contrast(look.light.model_copy(update=MEANING["light"]))
    dark, dark_changes = ensure_contrast(look.dark.model_copy(update=MEANING["dark"]))
    adjusted = [f"light.{n}" for n in light_changes] + [f"dark.{n}" for n in dark_changes]
    return look.model_copy(update={"light": light, "dark": dark}), adjusted


def to_look(answer: ModelLookAnswer) -> Look:
    """Validates what the model answered against the real schema (hex colors, one emoji)."""
    colors = answer.look.model_dump()
    for mode in ("light", "dark"):
        colors[mode] = {k: v.strip().lower() for k, v in colors[mode].items()}
    return Look.model_validate(colors)


def build_look_prompt(text: str, current: Look | None, history: list[LookTurn], locale: str) -> str:
    current_part = (
        f"The look shown now (change only what the request asks, keep the rest):\n{current.model_dump_json()}"
        if current
        else "There is no look yet: design a new one."
    )
    history_part = "\n".join(f"{turn.role}: {turn.text}" for turn in history) or "(none)"
    return f"""You design how a language learning website looks. A user describes a look in their own words,
and you answer with a complete look. You can change only these things:
- two palettes of colors, one for light mode (a light paper) and one for dark mode (a dark paper),
  with the same character;
- a soft background pattern: none, dots, waves, bubbles, stripes, triangles or grid;
- one emoji, repeated faintly in the background, or none;
- corners: sharp, soft or round.
The logo, the font and the layout cannot change.

Never refuse and never say something cannot be done. Translate the spirit of any request, however
unusual, into what you can change: its colors, its texture as a pattern, an emoji for its subject.
For example, falafel frying in oil could be golden brown and parsley green, with bubbles and 🧆.

Design from what the text evokes. When it evokes nothing you could design, answer with look null and
ask what they would like to see. When the user asks you something, answer it honestly first, and
design only if they asked for a look too. Never invent a link that is not there.

Rules:
- Colors as #RRGGBB.
- Keep text readable: ink and muted clearly darker than paper and surface in light mode, clearly lighter
  in dark mode; accent strong enough to read as text on surface. The service checks and corrects this.
- accent_soft is a pale tint of accent in light mode and a deep tint of it in dark mode.
- Build both palettes from one family of related hues, not unrelated colors.
- Tint the surfaces: paper and surface are never pure white or pure black, but carry a trace of the
  main hue (a green look: a barely green white, a very dark green black).
- Commit to one clear direction. Pattern, emoji and corners should tell the same story as the colors
  (soft and organic: round corners, waves or bubbles; technical or strict: sharp corners, grid).
- name: a few words for this look, taken from the latest request, not from the look shown now.
- message: short and friendly, one or two sentences: what you took from the request, or your answer
  and your question. Do not repeat an earlier message word for word. Write it in
  the language whose code is "{locale}", unless the user wrote in another language; then use theirs.

{current_part}

Earlier messages:
{history_part}

Request:
\"\"\"
{text}
\"\"\""""


class LookDesigner(Protocol):
    model_name: str

    async def design(self, prompt: str) -> ModelLookAnswer: ...


class GeminiDesigner:
    def __init__(self, api_key: str, model_name: str):
        from google import genai  # imported here so tests never need the SDK configured
        from langsmith.wrappers import wrap_gemini

        self._client = wrap_gemini(genai.Client(api_key=api_key), chat_name="gemini")
        self.model_name = model_name

    async def design(self, prompt: str) -> ModelLookAnswer:
        from google.genai import types

        response = await self._client.aio.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ModelLookAnswer,
                # More freedom than for words: a look is a matter of taste, not of correctness.
                temperature=0.9,
            ),
        )
        answer = response.parsed
        if not isinstance(answer, ModelLookAnswer):
            answer = ModelLookAnswer.model_validate_json(response.text or "{}")
        return answer


class OpenRouterDesigner:
    def __init__(self, settings: Settings):
        # More freedom than for words: a look is a matter of taste, not of correctness.
        self._chain = openrouter_chat(settings, temperature=0.9).with_structured_output(
            ModelLookAnswer, method="json_schema"
        )
        self.model_name = settings.llm_model

    async def design(self, prompt: str) -> ModelLookAnswer:
        answer = await self._chain.ainvoke(prompt)
        if not isinstance(answer, ModelLookAnswer):
            raise ValueError("The model did not answer in the expected shape")
        return answer


def build_designer(settings: Settings) -> LookDesigner:
    """OpenRouter when its key is set, Gemini otherwise; ValueError when neither is configured."""
    if uses_openrouter(settings):
        return OpenRouterDesigner(settings)
    if settings.gemini_api_key:
        return GeminiDesigner(settings.gemini_api_key, settings.gemini_model)
    raise ValueError("No model configured: set OPENROUTER_API_KEY or GEMINI_API_KEY")


@traceable(name="look", process_inputs=request_only)
async def run_look(request: LookRequest, designer: LookDesigner) -> LookResponse:
    """Ask the model, validate its answer against the real schema (one retry when it does not fit),
    then correct the colors for contrast."""
    prompt = build_look_prompt(request.text, request.current, request.history, request.locale)
    for attempt in (1, 2):
        try:
            answer = await designer.design(prompt)
            designed = to_look(answer) if answer.look else None
            break
        except Exception as error:
            if attempt == 2:
                raise ModelUnavailable(designer.model_name, error) from error
    if designed is None:
        # Nothing to design (a name, a greeting): the designer asks a question and the look shown stays.
        return LookResponse(look=None, message=answer.message, adjusted=[], model=designer.model_name)
    fixed, adjusted = readable(designed)
    return LookResponse(look=fixed, message=answer.message, adjusted=adjusted, model=designer.model_name)
