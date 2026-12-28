"""Errors of the service's logic. They know nothing about HTTP; main.py turns them into answers."""

from typing import Literal

# What went wrong with the model, in the terms the user can act on:
# - busy: the provider is overloaded or rate limited. Waiting a moment helps.
# - timeout: the model ran out of its time (LLM_TIMEOUT_SECONDS). Trying again helps.
# - unusable_answer: the model answered, but not in a shape we could use (broken JSON, the wrong
#   alphabet). Asking again, or in other words, helps.
# - failed: anything else (a provider that is down, a bad key). Waiting may or may not help.
type ModelProblem = Literal["busy", "unusable_answer", "timeout", "failed"]

# HTTP statuses a provider uses for "too many requests" and "overloaded, come back later".
_BUSY_STATUSES = {429, 503, 529}


class ProviderBusy(Exception):
    """The provider said "too many requests" in its own way, not with one of the statuses above."""


def model_problem(error: BaseException) -> ModelProblem:
    """Names a provider's error without importing its SDK: the OpenAI client has status_code, Google's
    client has code, httpx keeps the whole response, and all name their timeouts so. The
    error's cause is looked at too, for an error LangChain wrapped."""
    for e in (error, error.__cause__):
        if e is None:
            continue
        response = getattr(e, "response", None)
        status = (
            getattr(e, "status_code", None)
            or getattr(e, "code", None)
            or getattr(response, "status_code", None)
        )
        if isinstance(e, ProviderBusy):
            return "busy"
        if isinstance(status, int) and status in _BUSY_STATUSES:
            return "busy"
        if isinstance(e, TimeoutError) or "Timeout" in type(e).__name__:
            return "timeout"
    # A shape we could not read: pydantic's ValidationError, a JSON error and LangChain's
    # OutputParserException are all ValueErrors, and so is our own "the wrong alphabet".
    if isinstance(error, ValueError):
        return "unusable_answer"
    return "failed"


class ModelUnavailable(Exception):
    """The language model is busy, failed, or answered in a shape we could not use. Clients may retry;
    problem says which, so the user reads what helps."""

    def __init__(self, model_name: str, error: Exception):
        super().__init__(f"Language model unavailable ({model_name}): {error}")
        self.model_name = model_name
        self.problem: ModelProblem = model_problem(error)


class ConversationNotFound(Exception):
    """No conversation with this id belongs to the caller. Whether it exists for someone else is not said."""

    def __init__(self, conversation_id: str):
        super().__init__("Conversation not found")
        self.conversation_id = conversation_id


class SearchUnavailable(Exception):
    """The web search failed or answered in a shape we could not use. The chat goes on without it."""

    def __init__(self, error: Exception):
        super().__init__(f"Web search unavailable: {error}")


class ListNotFound(Exception):
    """No list with this id belongs to the caller. Whether it exists for someone else is not said."""

    def __init__(self, list_id: str):
        super().__init__("List not found")
        self.list_id = list_id


class MemoryNotFound(Exception):
    """The caller has no memory with this id. Whether someone else does is not said."""

    def __init__(self, memory_id: str):
        super().__init__("Memory not found")
        self.memory_id = memory_id


class NothingToSave(Exception):
    """The conversation's list is empty, so there is no list to make of it."""

    def __init__(self, conversation_id: str):
        super().__init__("The conversation has no words to save yet")
        self.conversation_id = conversation_id
