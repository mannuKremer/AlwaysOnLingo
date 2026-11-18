from packs.evaluators import catalog_rate, colors_kept, level_match, look_outcome


def word(level: int) -> dict:
    return {"word": "w", "level": level}


def test_level_match_counts_words_at_or_below_the_level():
    outputs = {"words": [word(1), word(1), word(2), word(3)]}
    assert level_match({"level": 1}, outputs)["score"] == 0.5
    assert level_match({"level": 3}, outputs)["score"] == 1.0


def test_level_match_skips_requests_without_a_level():
    assert level_match({"level": None}, {"words": [word(2)]})["score"] is None


def test_catalog_rate_is_the_share_from_the_catalog():
    assert catalog_rate({"words": [word(1)] * 4, "from_catalog": 3})["score"] == 0.75
    assert catalog_rate({"words": [], "from_catalog": 0})["score"] == 0.0


def test_look_outcome_scores_designing_and_asking():
    look = {"look": {"name": "Sea"}, "message": "Blue and waves."}
    question = {"look": None, "message": "What would you like to see?"}
    assert look_outcome(look, {"outcome": "design"})["score"] == 1.0
    assert look_outcome(question, {"outcome": "ask"})["score"] == 1.0
    assert look_outcome(question, {"outcome": "design"})["score"] == 0.0
    assert look_outcome(look, {"outcome": "ask"})["score"] == 0.0


def test_colors_kept_counts_only_the_model_colors():
    moved = {"look": {"name": "Sea"}, "adjusted": ["light.ink", "dark.muted", "light.edge", "dark.mint"]}
    assert colors_kept(moved)["score"] == 1 - 2 / 16
    assert colors_kept({"look": {"name": "Sea"}, "adjusted": []})["score"] == 1.0
    assert colors_kept({"look": None, "adjusted": []})["score"] is None
