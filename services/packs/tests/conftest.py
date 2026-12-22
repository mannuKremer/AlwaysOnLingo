import os

# Tests must never send traces, even when a developer's .env holds a LangSmith key.
os.environ["LANGSMITH_TRACING"] = "false"

import pytest  # noqa: E402

from packs.deps import get_translation_judge  # noqa: E402
from packs.main import app  # noqa: E402
from packs.models import ModelTranslationCheck, ModelTranslationVerdict  # noqa: E402


class ApprovingJudge:
    """A translation judge that accepts every word, for tests about something else."""

    model_name = "fake-judge"

    async def answer(self, prompt: str, on_partial=None) -> ModelTranslationCheck:
        numbers = [int(line.split(".")[0]) for line in prompt.splitlines() if line[:1].isdigit()]
        verdicts = [ModelTranslationVerdict(number=n, correct=True, problem="") for n in numbers]
        return ModelTranslationCheck(verdicts=verdicts)


@pytest.fixture(autouse=True)
def approving_judge():
    """Every route gets a judge that accepts everything, unless a test sets its own."""
    app.dependency_overrides[get_translation_judge] = lambda: ApprovingJudge()
    yield
