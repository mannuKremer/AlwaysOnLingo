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
