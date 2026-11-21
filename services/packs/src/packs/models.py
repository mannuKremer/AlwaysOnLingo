"""The contract of the service: what a client sends and what it gets back.

Clients (iPhone, web, Android) follow these shapes; FastAPI publishes them as an OpenAPI schema.
"""

from typing import Annotated, Literal

import emoji
from pydantic import BaseModel, Field, field_validator

Level = Literal[1, 2, 3]


class SuggestRequest(BaseModel):
    text: str = Field(
        min_length=3, max_length=4000, description="An intent or a piece of text, in any language."
    )
    target: str = Field(min_length=2, max_length=3, description="Language being learned, e.g. 'ru'.")
    helper: str = Field(min_length=2, max_length=3, description="Language already known, e.g. 'he'.")
    level: Level | None = Field(
        default=None, description="1 basic, 2 intermediate, 3 advanced; none for any."
    )
    count: int = Field(default=20, ge=5, le=50, description="How many words to return.")
    locale: str = Field(
        default="en", min_length=2, max_length=5, description="Interface language, for the reasons."
    )


class SuggestedWord(BaseModel):
    word: str = Field(description="The word in the target language, in its base form.")
    translation: str = Field(description="The word in the helper language.")
    transliteration: str | None = Field(default=None, description="Only from the catalog, for now.")
    level: Level
    reason: str = Field(description="Why this word fits the request, in a few words.")
    concept_id: str | None = Field(default=None, description="Set when the word was found in the catalog.")
    verified: bool = Field(description="True when it comes from the reviewed catalog, false when generated.")


class SuggestResponse(BaseModel):
    words: list[SuggestedWord]
    from_catalog: int
    generated: int
    model: str


class MeResponse(BaseModel):
    caller: str = Field(description="Who the quota counts: 'user:<id>', 'app:ios', or 'local'.")
    daily_limit: int | None = Field(description="Requests a day for this caller; none when not counted.")


class ModelWord(BaseModel):
    """One word as the language model returns it, before it is checked against the catalog."""

    word: str
    translation: str
    english: str = Field(description="The English base form, used to find the word in the catalog.")
    # A plain integer: model schemas handle numeric enums poorly, so the service clamps it to 1..3.
    level: int
    reason: str


class ModelAnswer(BaseModel):
    words: list[ModelWord]


# --- Look: how the web app looks, designed by the model from what the user writes ---

HexColor = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$", description="A color as #RRGGBB.")]
Pattern = Literal["none", "dots", "waves", "bubbles", "stripes", "triangles", "grid"]
Corners = Literal["sharp", "soft", "round"]

# The colors the model chooses. Each name is a color token of the web app (--color-<name>).
PALETTE_COLORS = ("paper", "surface", "line", "ink", "muted", "accent", "accent_soft", "magenta")


class ModelPalette(BaseModel):
    """The palette as the model returns it: plain strings, because model schemas ignore regex patterns."""

    paper: str = Field(description="Page background.")
    surface: str = Field(description="Cards, menus and the input, on top of paper.")
    line: str = Field(description="Thin borders and dividers.")
    ink: str = Field(description="Main text.")
    muted: str = Field(description="Secondary text.")
    accent: str = Field(description="The main color: buttons, links, the translation on a word card.")
    accent_soft: str = Field(description="A pale tint of accent, behind chips and hovered menu items.")
    magenta: str = Field(description="The second color of the gradient that starts at accent.")


class ModelLook(BaseModel):
    name: str = Field(description="A short name for the look, two or three words.")
    light: ModelPalette = Field(description="The look in light mode: a light paper.")
    dark: ModelPalette = Field(description="The same look in dark mode: a dark paper.")
    pattern: Pattern = Field(description="A soft pattern in the page background.")
    motif: str | None = Field(default=None, description="One emoji, repeated faintly in the background.")
    corners: Corners


class ModelLookAnswer(BaseModel):
    look: ModelLook | None = Field(
        description="The look, or null only when the text describes nothing to design (a name, a greeting)."
    )
    message: str = Field(
        description="One sentence to the user: what was taken from the request, "
        "or one short question when look is null."
    )


class Palette(BaseModel):
    paper: HexColor
    surface: HexColor
    line: HexColor
    ink: HexColor
    muted: HexColor
    accent: HexColor
    accent_soft: HexColor
    magenta: HexColor
    # Chosen by the service, never by the model:
    # text on accent and on the gradient (black or white),
    on_accent: HexColor = "#ffffff"
    # the catalog seal and the generated sparkles (their hue is fixed, their lightness made readable),
    mint: HexColor = "#2fc99a"
    ember: HexColor = "#e8743b"
    # and the border of text fields, which must be visible (3:1) while other lines stay soft.
    edge: HexColor = "#e3e0f5"


class Look(BaseModel):
    name: str = Field(max_length=40)
    light: Palette
    dark: Palette
    pattern: Pattern
    motif: str | None = Field(default=None, description="Exactly one emoji, or none.")
    corners: Corners

    @field_validator("motif")
    @classmethod
    def one_emoji(cls, value: str | None) -> str | None:
        if value is None or value.strip() == "":
            return None
        value = value.strip()
        if not emoji.is_emoji(value):
            raise ValueError("motif must be exactly one emoji")
        return value


class LookTurn(BaseModel):
    role: Literal["user", "designer"]
    text: str = Field(max_length=500)


class LookRequest(BaseModel):
    text: str = Field(min_length=2, max_length=500, description="What the user wants, in any language.")
    current: Look | None = Field(default=None, description="The look shown now, to refine.")
    history: list[LookTurn] = Field(default=[], max_length=6, description="The last messages, oldest first.")
    locale: str = Field(default="en", min_length=2, max_length=5, description="Interface language.")


class LookResponse(BaseModel):
    look: Look | None = Field(
        description="Null when the designer asks a question instead; the look shown stays."
    )
    message: str
    adjusted: list[str] = Field(description="Colors the service changed for contrast, e.g. 'dark.muted'.")
    model: str
