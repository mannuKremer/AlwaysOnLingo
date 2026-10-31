"""The contract of the service: what a client sends and what it gets back.

Clients (iPhone, web, Android) follow these shapes; FastAPI publishes them as an OpenAPI schema.
"""

from typing import Literal

from pydantic import BaseModel, Field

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
