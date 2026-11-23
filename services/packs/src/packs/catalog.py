"""The verified word catalog, read from the same CDN the app uses.

The manifest says which immutable concepts/v<N>.json is current. The catalog is kept in memory and
checked again after a while. Lookups know nothing about specific languages.
"""

import time
import unicodedata
from dataclasses import dataclass, field

import httpx

from .scripts import most_common_script


def normalize(text: str) -> str:
    """Folds case and strips marks (accents, Hebrew vowel points, stress marks) for matching."""
    decomposed = unicodedata.normalize("NFKD", text.strip().casefold())
    without_marks = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(without_marks.split())


@dataclass
class Form:
    text: str
    transliterations: dict[str, str] = field(default_factory=dict)


@dataclass
class Concept:
    id: str
    level: int | None
    category: str | None
    forms: dict[str, Form]


class Catalog:
    def __init__(self, concepts: list[Concept], languages: dict[str, str], version: int):
        self.version = version
        self.languages = languages  # code -> English name
        self.concepts = concepts
        self._scripts: dict[str, str | None] = {}
        # Every concept with this form, in rank order: one word can be several concepts
        # (several meanings, or the same word in two lists with different languages).
        self._index: dict[tuple[str, str], list[Concept]] = {}
        for concept in concepts:
            for code, form in concept.forms.items():
                self._index.setdefault((code, normalize(form.text)), []).append(concept)

    @classmethod
    def from_json(cls, data: dict) -> "Catalog":
        concepts = [
            Concept(
                id=c["id"],
                level=c.get("level"),
                category=c.get("category"),
                forms={
                    code: Form(text=f["text"], transliterations=f.get("transliterations") or {})
                    for code, f in c["forms"].items()
                },
            )
            for c in sorted(data["concepts"], key=lambda c: c.get("rank", 0))
        ]
        languages = {lang["code"]: lang["englishName"] for lang in data.get("languages", [])}
        return cls(concepts, languages, data.get("version", 0))

    def find(self, language: str, text: str, having: tuple[str, ...] = ()) -> Concept | None:
        """The most common concept (lowest rank) with this form that also has every language in `having`."""
        candidates = self._index.get((language, normalize(text)), [])
        return next((c for c in candidates if all(code in c.forms for code in having)), None)

    def language_name(self, code: str) -> str:
        return self.languages.get(code, code)

    def script(self, code: str) -> str | None:
        """The alphabet a language is written in, learned from its forms in the catalog ("CYRILLIC" for
        Russian). None for a language with no forms: then nothing is checked."""
        if code not in self._scripts:
            self._scripts[code] = most_common_script(
                c.forms[code].text for c in self.concepts if code in c.forms
            )
        return self._scripts[code]


class CatalogSource:
    """Downloads the catalog from the CDN and reuses it until the time to live passes."""

    def __init__(self, base_url: str, ttl_seconds: int):
        self.base_url = base_url if base_url.endswith("/") else base_url + "/"
        self.ttl_seconds = ttl_seconds
        self._catalog: Catalog | None = None
        self._checked_at = 0.0

    async def get(self) -> Catalog:
        if self._catalog and time.monotonic() - self._checked_at < self.ttl_seconds:
            return self._catalog
        async with httpx.AsyncClient(timeout=30) as client:
            manifest = (await client.get(self.base_url + "manifest.json")).raise_for_status().json()
            if not self._catalog or manifest["version"] != self._catalog.version:
                data = (await client.get(self.base_url + manifest["path"])).raise_for_status().json()
                self._catalog = Catalog.from_json(data)
        self._checked_at = time.monotonic()
        return self._catalog
