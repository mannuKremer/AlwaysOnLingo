"""Asks a language model which words fit what the user wrote.

The model is any StructuredModel that answers in the shape ModelAnswer (llm.py); tests use a fake.
"""

from .config import Settings
from .llm import StructuredModel, build_model
from .models import ModelAnswer

LEVELS = {1: "basic", 2: "intermediate", 3: "advanced"}


def build_prompt(
    text: str, target: str, helper: str, level: int | None, count: int, locale: str = "en"
) -> str:
    level_line = (
        f"Choose words at the {LEVELS[level]} level (1 basic, 2 intermediate, 3 advanced)."
        if level
        else "Choose words at any level, and rate each one (1 basic, 2 intermediate, 3 advanced)."
    )
    return f"""You help a person learn vocabulary in {target}. They already know {helper}.

They wrote the text below. It is either an intent (a situation they are preparing for, like a new job
or a move) or material (an article, a story, a list). Choose the {count} words that would help them most:
for an intent, the words they will need in that situation; for material, the important words in it.

Rules:
- word: in {target}, in its dictionary base form (infinitive for verbs, singular for nouns).
- translation: the most natural {helper} equivalent of that meaning, in its base form.
- english: the English base form of the same meaning; verbs start with "to ".
- level: 1, 2 or 3.
- reason: a few words on why it fits, written in the language whose code is "{locale}" (the language
  the person reads the app in), whatever the language of the text.
- Content words only: no names, no numbers, no function words like articles or particles.
- No duplicates, and one meaning per word.
- {level_line}

Text:
\"\"\"
{text}
\"\"\""""


# A model that answers with words; the provider classes are generic and live in llm.py.
type Suggester = StructuredModel[ModelAnswer]


def build_suggester(settings: Settings) -> Suggester:
    return build_model(settings, ModelAnswer, temperature=0.3)
