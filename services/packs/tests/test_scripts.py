"""Alphabets, from Unicode names and from the catalog's own forms."""

from test_suggest import CATALOG

from packs.scripts import most_common_script, scripts_of, written_in


def test_the_script_of_a_text_ignores_everything_but_letters():
    assert scripts_of("кофе, 2 раза!") == {"CYRILLIC"}
    assert scripts_of("שָׁלוֹם") == {"HEBREW"}  # vowel points are marks, not letters
    assert scripts_of("caffè") == {"LATIN"}
    assert scripts_of("להעшиיר") == {"HEBREW", "CYRILLIC"}
    assert scripts_of("123 ...") == set()


def test_written_in():
    assert written_in("офис", {"CYRILLIC"})
    assert not written_in("סלוז", {"CYRILLIC"})
    assert not written_in("Րեյչար գալուստ", {"HEBREW", "LATIN"})


def test_a_language_script_is_learned_from_the_catalog():
    assert (CATALOG.script("ru"), CATALOG.script("he"), CATALOG.script("en")) == (
        "CYRILLIC",
        "HEBREW",
        "LATIN",
    )
    assert CATALOG.script("xx") is None
    assert most_common_script(["ab", "в"]) == "LATIN"
