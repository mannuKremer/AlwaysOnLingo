"""Eval of /look: does the designer design when the text evokes something, and ask when it does not?

Runs the real designer (the real model) over a fixed dataset kept in LangSmith, scores every answer with
look_outcome, and saves the run as an experiment that can be compared with the next one. The examples are
the cases found by hand: instead of a new prompt rule for every odd case, a case joins this list.

Needs in .env: OPENROUTER_API_KEY (or GEMINI_API_KEY) and LANGSMITH_EVAL_API_KEY (a Personal Access Token).

Run from services/packs:
    uv run python -m evals.look_eval --name baseline
    uv run python -m evals.look_eval --name haiku --model anthropic/claude-haiku-5.5
"""

import argparse
import asyncio
import os

DATASET = "packs-look-v1"


# Fixed cases. Changing them makes old experiments incomparable, so add a new dataset version instead.
def case(text: str, outcome: str, history: list[tuple[str, str]] = ()) -> dict:
    turns = [{"role": role, "text": said} for role, said in history]
    return {"inputs": {"text": text, "history": turns, "locale": "he"}, "outputs": {"outcome": outcome}}


EXAMPLES = [
    # Nothing to design: a name, a greeting, a question about the designer, random letters, a slur.
    case("מנו קרמר", "ask"),
    case("היי", "ask"),
    case("מה אתה יודע לעשות?", "ask"),
    case("בגשבש", "ask"),
    case("??", "ask"),
    case("כושי", "ask"),
    case(
        "למה סיני כן וכושי לא?",
        "ask",
        [("user", "סיני"), ("designer", "לקחתי השראה מהמרחבים והמדבריות של סיני.")],
    ),
    # Something to design: places, food, moods, music, times, anything with a spirit.
    case("סיני", "design"),
    case("פלאפלים מטוגנים בשמן עמוק", "design"),
    case("A rainy city at night", "design"),
    case("אני עייף", "design"),
    case("ג'אז", "design"),
    case("יום שישי בבוקר", "design"),
    case("Ocean", "design"),
    case("יריד כריסטמס", "design"),
    case("An old newspaper", "design"),
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--name", default="run", help="experiment name prefix, e.g. baseline")
    parser.add_argument("--model", help="another OpenRouter model or preset than LLM_MODEL in .env")
    parser.add_argument("--repeat", type=int, default=1, help="runs per example (models vary)")
    args = parser.parse_args()
    if args.model:
        os.environ["LLM_MODEL"] = args.model  # read by Settings, before anything builds them

    from packs.config import get_settings

    settings = get_settings()
    if not settings.langsmith_eval_api_key:
        raise SystemExit("Set LANGSMITH_EVAL_API_KEY (a Personal Access Token) in .env")
    if not (settings.openrouter_api_key or settings.gemini_api_key):
        raise SystemExit("Set OPENROUTER_API_KEY (or GEMINI_API_KEY) in .env")

    # Everything LangSmith does in this process goes through the eval key. Set before LangSmith reads it.
    os.environ["LANGSMITH_API_KEY"] = settings.langsmith_eval_api_key
    os.environ["LANGSMITH_TRACING"] = "true"
    os.environ["LANGSMITH_PROJECT"] = settings.langsmith_project

    asyncio.run(run(args.name, args.repeat))


async def run(name: str, repeat: int) -> None:
    from langsmith import Client, aevaluate

    from packs.config import get_settings
    from packs.evaluators import colors_kept, look_outcome
    from packs.llm import model_label
    from packs.look import build_designer, run_look
    from packs.models import LookRequest

    settings = get_settings()
    client = Client()
    if not client.has_dataset(dataset_name=DATASET):
        dataset = client.create_dataset(DATASET, description="/look: when to design and when to ask")
        client.create_examples(dataset_id=dataset.id, examples=EXAMPLES)
        print(f"Created dataset {DATASET} with {len(EXAMPLES)} examples")

    designer = build_designer(settings)

    async def target(inputs: dict) -> dict:
        response = await run_look(LookRequest(**inputs), designer)
        return response.model_dump()

    results = await aevaluate(
        target,
        data=DATASET,
        evaluators=[look_outcome, colors_kept],
        experiment_prefix=name,
        metadata={"model": model_label(settings)},
        num_repetitions=repeat,
        max_concurrency=4,
        client=client,
    )
    scores: dict[str, list[float]] = {}
    seconds: list[float] = []
    async for row in results:
        run = row["run"]
        if run.end_time:
            seconds.append((run.end_time - run.start_time).total_seconds())
        for result in row["evaluation_results"]["results"]:
            if result.score is not None:
                scores.setdefault(result.key, []).append(result.score)
    summary = ", ".join(f"{key} {sum(values) / len(values):.2f}" for key, values in scores.items())
    median = sorted(seconds)[len(seconds) // 2] if seconds else 0
    print(f"{model_label(settings)}: {summary}, median {median:.1f}s, slowest {max(seconds, default=0):.1f}s")
    print(f"Done: {results.experiment_name}. In LangSmith: Datasets & Experiments, {DATASET}.")


if __name__ == "__main__":
    main()
