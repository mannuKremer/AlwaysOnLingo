"""Which alphabet (Unicode script) a text is written in, to catch a model that slips into another one.

Seen with small models: a Hebrew word in a Russian list, Cyrillic letters inside a Hebrew sentence, a
whole reply in Armenian. No language is named here: the script of each language is learned from the
catalog's own forms (Catalog.script), so a new language needs no code.
"""

import unicodedata
from collections.abc import Iterable


def letter_script(char: str) -> str | None:
    """The script of one letter, from its Unicode name ("CYRILLIC SMALL LETTER A" -> "CYRILLIC").
    None for anything that is not a letter (digits, spaces, punctuation, marks)."""
    if not char.isalpha():
        return None
    name = unicodedata.name(char, "")
    return name.split(" ", 1)[0] or None


def scripts_of(text: str) -> set[str]:
    return {script for char in text if (script := letter_script(char))}


def most_common_script(texts: Iterable[str]) -> str | None:
    counts: dict[str, int] = {}
    for text in texts:
        for char in text:
            if script := letter_script(char):
                counts[script] = counts.get(script, 0) + 1
    return max(counts, key=counts.__getitem__) if counts else None


def written_in(text: str, allowed: set[str]) -> bool:
    """True when every letter of the text is in one of the allowed scripts."""
    return scripts_of(text) <= allowed


def word_key(word: str) -> str:
    """What two spellings of a word are compared by: no spaces around it, and no difference between
    capital and small letters. The same in a conversation and in long term memory."""
    return word.strip().casefold()
