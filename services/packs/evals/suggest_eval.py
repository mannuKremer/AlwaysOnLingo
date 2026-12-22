"""First eval of /suggest: does the model respect the requested level, and how much comes from the catalog?

Runs the real pipeline (the real model, real catalog) over a fixed dataset kept in LangSmith, scores every
response, and saves the run as an experiment that can be compared with the next one.

Needs in .env: GEMINI_API_KEY and LANGSMITH_EVAL_API_KEY (a Personal Access Token: the eval reads and
writes datasets, which a Tracing Only key cannot do).

Run from services/packs:
    uv run python -m evals.suggest_eval --name baseline
"""

import argparse
import asyncio
import os

DATASET = "packs-suggest-v1"


# Fixed requests. Changing them makes old experiments incomparable, so add a new dataset version instead.
def example(text: str, target: str, helper: str, level: int) -> dict:
    return {"text": text, "target": target, "helper": helper, "level": level}


EXAMPLES = [
    example("I start working in a cafe in Rome next week", "it", "he", 1),
    example("We are going to a restaurant in Milan for my birthday", "it", "he", 1),
    example("I am moving to Berlin with my wife and two kids", "en", "he", 2),
    example("My first day at a fintech startup, meetings all day", "en", "he", 2),
    example("I need to see a doctor in Moscow, I have a fever", "ru", "he", 1),
    example("An article about the elections and the new government", "ru", "he", 3),
    example("Renting a two room apartment in Haifa", "en", "ru", 2),
    example("A job interview for a software engineer position", "it", "en", 3),
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--name", default="run", help="experiment name prefix, e.g. baseline")
    parser.add_argument("--count", type=int, default=10, help="words asked for in every example")
    args = parser.parse_args()

    from packs.config import get_settings

    settings = get_settings()
    if not settings.langsmith_eval_api_key:
        raise SystemExit("Set LANGSMITH_EVAL_API_KEY (a Personal Access Token) in .env")
    if not (settings.openrouter_api_key or settings.gemini_api_key):
        raise SystemExit("Set OPENROUTER_API_KEY (or GEMINI_API_KEY) in .env")

    # Everything LangSmith does in this process (the dataset, the experiment and the traces of each
    # example) goes through the eval key. Set before LangSmith reads its settings.
    os.environ["LANGSMITH_API_KEY"] = settings.langsmith_eval_api_key
    os.environ["LANGSMITH_TRACING"] = "true"
    os.environ["LANGSMITH_PROJECT"] = settings.langsmith_project

    asyncio.run(run(args.name, args.count))


async def run(name: str, count: int) -> None:
    from langsmith import Client, aevaluate

    from packs.catalog import CatalogSource
    from packs.config import get_settings
    from packs.evaluators import catalog_rate, level_match
    from packs.llm import model_label
    from packs.models import SuggestRequest
    from packs.suggest import run_suggest
    from packs.suggester import build_suggester
    from packs.translation_check import build_translation_judge

    settings = get_settings()
    client = Client()
    if not client.has_dataset(dataset_name=DATASET):
        dataset = client.create_dataset(DATASET, description="Fixed /suggest requests, tracks and levels")
        client.create_examples(dataset_id=dataset.id, examples=[{"inputs": example} for example in EXAMPLES])
        print(f"Created dataset {DATASET} with {len(EXAMPLES)} examples")

    catalog = await CatalogSource(settings.catalog_base_url, settings.catalog_ttl_seconds).get()
    suggester = build_suggester(settings)
    # The real pipeline, with its translation check: rejected words never reach the evaluators.
    judge = build_translation_judge(settings)

    async def target(inputs: dict) -> dict:
        request = SuggestRequest(**inputs, count=count)
        response = await run_suggest(request, catalog, suggester, judge)
        return response.model_dump()

    results = await aevaluate(
        target,
        data=DATASET,
        evaluators=[level_match, catalog_rate],
        experiment_prefix=name,
        metadata={"model": model_label(settings), "count": count},
        # Gentle on the provider: the free Gemini tier allows only a few requests a minute.
        max_concurrency=2,
        client=client,
    )
    print(f"Done: {results.experiment_name}. In LangSmith: Datasets & Experiments, {DATASET}.")


if __name__ == "__main__":
    main()
