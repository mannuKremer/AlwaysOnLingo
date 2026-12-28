"""Long term memory around a chat turn: what is read before it, and what is saved after it.

Memory is a help, never a condition: when it cannot be read or saved, the turn goes on without it. So
recall and remember never raise, except when the turn itself is stopped.

The rest is for the user, outside a turn: seeing what is remembered, deleting it, and the switch. There an
error is an error: a user who deletes something must know when it was not deleted.
"""

import asyncio
import logging
from dataclasses import dataclass

from .errors import MemoryNotFound
from .memory_store import KnownWord, MemoryStore
from .models import MemoryResponse, Remembered, RememberedWord

logger = logging.getLogger(__name__)

# How long a turn waits for memory, before it and after it, when the database is slow.
MAX_SECONDS = 2


@dataclass(frozen=True)
class Recalled:
    """What memory holds for this turn: the known words of its target language, newest first."""

    known_words: tuple[str, ...] = ()


def _shown(known: KnownWord) -> RememberedWord:
    return RememberedWord(id=known.id, target=known.target, word=known.word, created_at=known.created_at)


async def recall(store: MemoryStore | None, owner: str, target: str) -> Recalled | None:
    """What is remembered, or None when this turn has no memory: it is off for everybody (no store), the
    user turned it off, or it could not be read. Without memory nothing is saved after the turn either."""
    if store is None:
        return None
    try:
        async with asyncio.timeout(MAX_SECONDS):
            if not await store.is_enabled(owner):
                return None
            return Recalled(tuple(known.word for known in await store.known_words(owner, target)))
    except Exception as error:
        logger.warning("Memory could not be read, the turn goes on without it: %r", error)
        return None


async def remember(
    store: MemoryStore | None, owner: str, target: str, known: list[str], not_known: list[str]
) -> Remembered | None:
    """Saves what the user's message said they know, and forgets what they do not know after all. Returns
    what really changed, for the reply to show; None when nothing did."""
    if store is None or not (known or not_known):
        return None
    try:
        async with asyncio.timeout(MAX_SECONDS):
            forgotten = await store.forget_known_words(owner, target, not_known) if not_known else []
            added = await store.add_known_words(owner, target, known) if known else []
    except Exception as error:
        logger.warning("Memory could not be saved: %r", error)
        return None
    if not (added or forgotten):
        return None
    return Remembered(
        known_words=[_shown(k) for k in added],
        forgotten=[k.word for k in forgotten],
    )


async def read_memory(store: MemoryStore, owner: str, *, available: bool) -> MemoryResponse:
    """Everything that is remembered, also when memory is off: what is there can always be seen."""
    return MemoryResponse(
        available=available,
        enabled=await store.is_enabled(owner),
        known_words=[_shown(k) for k in await store.known_words(owner)],
    )


async def delete_known_word(store: MemoryStore, owner: str, word_id: str) -> None:
    if not await store.delete_known_word(owner, word_id):
        raise MemoryNotFound(word_id)
