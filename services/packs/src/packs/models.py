"""The contract of the service: what a client sends and what it gets back.

Clients (iPhone, web, Android) follow these shapes; FastAPI publishes them as an OpenAPI schema.
"""

from datetime import datetime
from typing import Annotated, Literal

import emoji
from ag_ui.core import RunAgentInput
from pydantic import BaseModel, Field, StringConstraints, field_validator

from .errors import ModelProblem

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
    group: str | None = Field(
        default=None,
        description="The situation the chat put the word in, in the interface language; "
        "none for words from /suggest or from before groups.",
    )


class SuggestResponse(BaseModel):
    words: list[SuggestedWord]
    from_catalog: int
    generated: int
    model: str


class ModelFailure(BaseModel):
    """The 503 answer when the language model failed: detail for people reading logs, problem for the
    client to word (busy, unusable_answer, timeout, failed)."""

    detail: str
    problem: ModelProblem


# The OpenAPI entry of a model failure, for every route that asks the model.
MODEL_FAILURE: dict[int | str, dict] = {
    503: {"model": ModelFailure, "description": "The language model is busy, failed, or answered badly."}
}


class TranscriptionResponse(BaseModel):
    text: str = Field(description="What was said in the recording; empty when nothing was heard.")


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


class ModelChatWord(ModelWord):
    """A word of the chat: also the situation it belongs to, so the page can group the list."""

    group: str = Field(
        description="The situation the word belongs to, 2 to 4 words in the interface language "
        '(like "At the counter"). Words of one situation have exactly the same group.'
    )


# --- Chat: a conversation that refines one list of words ---


class ModelComparison(BaseModel):
    """Words of the list that are easy to confuse, as the model points them out."""

    words: list[str] = Field(description="2 or 3 words of the list, exactly as written in it.")
    difference: str = Field(
        description="One or two short sentences on when to use each, in the interface language."
    )


class ModelKnownWord(BaseModel):
    """A word the user said they know. People name it in any language ("I know the word for uniform"), so
    the model first copies what they wrote and then gives the word they are learning."""

    said: str = Field(description="The word exactly as it is written in the user's message, in any language.")
    word: str = Field(
        description="That word in the language being learned, as in the current list when it is there."
    )


class ModelChatAnswer(BaseModel):
    """One turn of the chat as the language model returns it: only what changes, never the whole list,
    so words the user did not ask about cannot change by accident.

    The model writes the fields in this order, and a streamed answer arrives in it: the message first,
    then what leaves the list (remove, known), so each word of add can be checked as soon as it is
    written."""

    message: str = Field(
        description="One or two short sentences to the user, in the interface language: what changed, "
        "or one short question when the request is too vague to act on."
    )
    remove: list[str] = Field(
        description="Words of the current list to take out, exactly as written in the list."
    )
    known: list[ModelKnownWord] = Field(
        description="Words the user said in this message that they already know."
    )
    not_known: list[str] = Field(
        description="Usually empty. Words of the known list that the user, in this message, says they "
        "forgot or do not know after all, or asks for by name, exactly as written there."
    )
    add: list[ModelChatWord] = Field(description="New words for the list, each in its situation.")
    compare: list[ModelComparison] = Field(
        default=[],
        description="Usually empty. At most one: words of the list a learner easily confuses.",
    )
    title: str | None = Field(
        default=None,
        description="A short title for the conversation (2 to 6 words) in the interface language, only when "
        "asked for one; otherwise null.",
    )


class ModelTranslationVerdict(BaseModel):
    """The judge's verdict on one generated word (translation_check.py)."""

    number: int = Field(description="The number of the line, as given.")
    correct: bool = Field(description="True only when the word and its translation are both right.")
    problem: str = Field(description="When not correct, a few words in English on what is wrong; else empty.")


class ModelTranslationCheck(BaseModel):
    verdicts: list[ModelTranslationVerdict]


class ResearchNotes(BaseModel):
    """What the chat's web research found, as the language model returns it (research.py). A list of
    single words, so nothing longer than a short expression can be copied from a page."""

    about: str = Field(
        description="One short sentence in English: what the work or topic is. Never a quote from it."
    )
    source: str = Field(description="The address of the page the words come from, or empty.")
    words: list[str] = Field(
        description="Up to 40 content words or short expressions (at most three words each) that appear "
        "in the pages and fit the request, each one alone, in the language it appears in. Never a line, a "
        "sentence or a part of one. Empty when the pages do not hold what was asked."
    )


# The longest message a user may send in the chat.
MESSAGE_MAX = 2000


class ChatSettings(BaseModel):
    """A chat turn's settings. They travel in the AG-UI run's forwardedProps; the user's text is the
    run's last user message."""

    level: Level | None = Field(default=None, description="Level for new words; may change between turns.")
    locale: str = Field(
        default="en", min_length=2, max_length=5, description="Interface language, for the bot's replies."
    )


class StartChatSettings(ChatSettings):
    target: str = Field(min_length=2, max_length=3, description="Language being learned; fixed for good.")
    helper: str = Field(min_length=2, max_length=3, description="Language already known; fixed for good.")


class ChatRunInput(RunAgentInput):
    """An AG-UI run of one more turn in a conversation, with our settings in forwardedProps."""

    forwarded_props: ChatSettings = Field(default_factory=ChatSettings)


class StartChatRunInput(RunAgentInput):
    """An AG-UI run that starts a conversation; forwardedProps also fixes its languages."""

    forwarded_props: StartChatSettings


# The longest title a conversation may have, whoever wrote it (the model or a rename).
TITLE_MAX = 80


class RememberedWord(BaseModel):
    """A word the user said they know, kept across conversations (memory_store.py)."""

    id: str
    target: str = Field(description="The language the word is in.")
    word: str
    created_at: datetime


class Remembered(BaseModel):
    """What a turn changed in the user's long term memory: only what was really saved."""

    known_words: list[RememberedWord] = Field(description="Words now remembered as known.")
    forgotten: list[str] = Field(description="Words no longer remembered as known.")


class MemoryResponse(BaseModel):
    """What is remembered about the caller across conversations, for them to see and delete."""

    available: bool = Field(
        description="False while long term memory is off for everybody: the chat neither uses nor adds to it."
    )
    enabled: bool = Field(description="The user's own switch.")
    known_words: list[RememberedWord] = Field(
        description="Words the user said they know, newest first, in every target language."
    )


class UpdateMemoryRequest(BaseModel):
    enabled: bool = Field(description="Off: nothing is used and nothing is added; what is there stays.")


class ChatRunState(BaseModel):
    """A conversation's state after a turn. A streamed turn sends it as the AG-UI state snapshot; the
    reply text travels apart, as text message events."""

    conversation_id: str = Field(description="The conversation, also the web address /conversations/<id>.")
    title: str | None = Field(description="The conversation's title; none until the model has named it.")
    words: list[SuggestedWord] = Field(description="The whole list after this turn.")
    added: list[str] = Field(description="Words that joined the list in this turn.")
    removed: list[str] = Field(description="Words that left the list in this turn.")
    already_known: list[str] = Field(
        default=[], description="Words that were not added, because the user said before that they know them."
    )
    remembered: Remembered | None = Field(
        default=None, description="What this turn changed in long term memory; null when nothing."
    )
    model: str


class ComparedWord(BaseModel):
    word: str
    translation: str


class Comparison(BaseModel):
    """A comparison card in a reply: words of the list that are easy to confuse, side by side. The
    model chooses to show one (generative UI); the service checks its words are in the list."""

    words: list[ComparedWord]
    difference: str = Field(description="When to use each, in the interface language.")


class ConversationMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str
    added: list[str] = Field(default=[], description="For a reply: words it added.")
    removed: list[str] = Field(default=[], description="For a reply: words it removed.")
    already_known: list[str] = Field(
        default=[], description="For a reply: words it did not add, because the user already knows them."
    )
    comparisons: list[Comparison] = Field(default=[], description="For a reply: its comparison cards.")


class SavedListStatus(BaseModel):
    """What the chat page needs to know about its list: is it saved, and is the saved copy current."""

    id: str
    up_to_date: bool = Field(description="False when the conversation's list changed since it was saved.")


class ConversationResponse(BaseModel):
    id: str
    title: str | None
    target: str
    helper: str
    messages: list[ConversationMessage] = Field(description="Oldest first.")
    words: list[SuggestedWord] = Field(description="The current list.")
    known: list[str] = Field(description="Words the user said they know.")
    saved_list: SavedListStatus | None = Field(default=None, description="The list saved from it, if any.")


class ConversationSummary(BaseModel):
    """One row of the list of conversations."""

    id: str
    title: str | None = Field(description="None until the model has named it; the page then shows the date.")
    target: str
    helper: str
    updated_at: datetime = Field(description="When the last turn happened; a rename does not move it.")


# Trimmed first, then measured: "  " is too short. For conversations and lists alike.
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_MAX)]


class RenameConversationRequest(BaseModel):
    title: Title


# --- Lists: a conversation's list saved as its own thing ("My lists" in the web app) ---


class ListPreviewWord(BaseModel):
    word: str
    translation: str


class ListSummary(BaseModel):
    """One card in My lists."""

    id: str
    title: str
    target: str
    helper: str
    conversation_id: str | None = Field(description="The conversation it was saved from; none once deleted.")
    on_lock_screen: bool
    word_count: int
    preview: list[ListPreviewWord] = Field(description="The first few words, in the list's order.")
    updated_at: datetime = Field(description="When it was last saved; a rename does not move it.")


class ListResponse(ListSummary):
    words: list[SuggestedWord] = Field(description="Every word, in the list's order.")


class SaveListRequest(BaseModel):
    conversation_id: str = Field(
        description="Saves this conversation's list; saving again replaces the words."
    )


class UpdateListRequest(BaseModel):
    """A rename, the Lock Screen, or both."""

    title: Title | None = None
    on_lock_screen: bool | None = Field(
        default=None,
        description="True puts it on the Lock Screen and takes any other off; false takes it off.",
    )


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
