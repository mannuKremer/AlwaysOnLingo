"""Scores for one /suggest response, used by the evals in evals/.

Each evaluator looks at one thing and returns a score between 0 and 1. They are plain functions, so the
unit tests can check them without a model, a network or LangSmith.
"""


def level_match(inputs: dict, outputs: dict) -> dict:
    """Share of words at or below the requested level. A request without a level is not scored."""
    words = outputs.get("words") or []
    level = inputs.get("level")
    if level is None or not words:
        return {"key": "level_match", "score": None}
    within = sum(1 for word in words if word["level"] <= level)
    return {"key": "level_match", "score": within / len(words)}


def catalog_rate(outputs: dict) -> dict:
    """Share of words that came from the verified catalog rather than from the model."""
    words = outputs.get("words") or []
    if not words:
        return {"key": "catalog_rate", "score": 0.0}
    return {"key": "catalog_rate", "score": outputs.get("from_catalog", 0) / len(words)}


def look_outcome(outputs: dict, reference_outputs: dict) -> dict:
    """1 when /look did what the example expects: designed a look ("design") or asked a question ("ask")."""
    designed = outputs.get("look") is not None
    expected = reference_outputs["outcome"]
    return {"key": "look_outcome", "score": float(designed == (expected == "design"))}


def colors_kept(outputs: dict) -> dict:
    """Share of the model's own colors (8 per palette, light and dark) the contrast check did not have to
    move: how readable the model's palettes were before the service fixed them. Not scored without a look.
    The computed colors (on_accent, mint, ember, edge) are the service's, so they do not count."""
    if outputs.get("look") is None:
        return {"key": "colors_kept", "score": None}
    from .models import PALETTE_COLORS

    own = {f"{mode}.{name}" for mode in ("light", "dark") for name in PALETTE_COLORS}
    moved = own.intersection(outputs.get("adjusted") or [])
    return {"key": "colors_kept", "score": 1 - len(moved) / len(own)}
