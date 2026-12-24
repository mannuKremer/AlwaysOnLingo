"""Where long term memory lives: what the site knows about a user across all their conversations.

With CHAT_DATABASE_URL set, in Postgres, in the schema `memory` (migration 20261223120000_memory), reached
through the chat's pool as the role packs_chat. Without it (tests, or a quick local run), in memory.

A memory belongs to a user, never to a conversation. The database cannot tell one user from another (the
service is one role for everybody), so every method here takes the owner, and every query names it.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from psycopg_pool import AsyncConnectionPool

from .scripts import word_key


@dataclass(frozen=True)
class KnownWord:
    """A word the user said they know, in one target language."""

    id: str
    target: str
    word: str
    created_at: datetime


class MemoryStore(Protocol):
    async def is_enabled(self, owner: str) -> bool:
        """The user's own switch. On until they turn it off."""
        ...

    async def set_enabled(self, owner: str, enabled: bool) -> None: ...

    async def known_words(self, owner: str, target: str | None = None) -> list[KnownWord]:
        """Newest first; of one target language, or of all of them."""
        ...

    async def add_known_words(self, owner: str, target: str, words: list[str]) -> list[KnownWord]:
        """Returns only the words that are new: one that is already known stays as it was."""
        ...

    async def forget_known_words(self, owner: str, target: str, words: list[str]) -> list[KnownWord]:
        """Forgets these words, however they are capitalized. Returns the ones that were there."""
        ...

    async def delete_known_word(self, owner: str, word_id: str) -> bool:
        """False when this user has no such word."""
        ...

    async def delete_everything(self, owner: str) -> None:
        """Everything that is remembered. The switch stays as the user left it."""
        ...


_COLUMNS = "id::text, target, word, created_at"


class PostgresMemoryStore:
    """The tables memory.settings and memory.known_words."""

    def __init__(self, pool: AsyncConnectionPool):
        self._pool = pool

    async def is_enabled(self, owner: str) -> bool:
        async with self._pool.connection() as conn:
            cursor = await conn.execute("select enabled from memory.settings where owner = %s", (owner,))
            row = await cursor.fetchone()
            return row["enabled"] if row else True

    async def set_enabled(self, owner: str, enabled: bool) -> None:
        async with self._pool.connection() as conn:
            await conn.execute(
                "insert into memory.settings (owner, enabled) values (%s, %s) "
                "on conflict (owner) do update set enabled = excluded.enabled, updated_at = now()",
                (owner, enabled),
            )

    async def known_words(self, owner: str, target: str | None = None) -> list[KnownWord]:
        condition, values = ("", (owner,)) if target is None else (" and target = %s", (owner, target))
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                f"select {_COLUMNS} from memory.known_words where owner = %s{condition} "
                "order by created_at desc, word",
                values,
            )
            return [KnownWord(**row) for row in await cursor.fetchall()]

    async def add_known_words(self, owner: str, target: str, words: list[str]) -> list[KnownWord]:
        # unnest turns the two arrays into rows, so many words are one statement. `do nothing` skips a
        # word that is already there, and `returning` then leaves it out.
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                "insert into memory.known_words (owner, target, word, word_key) "
                "select %s, %s, word, word_key from unnest(%s::text[], %s::text[]) as new (word, word_key) "
                f"on conflict (owner, target, word_key) do nothing returning {_COLUMNS}",
                (owner, target, [w.strip() for w in words], [word_key(w) for w in words]),
            )
            return [KnownWord(**row) for row in await cursor.fetchall()]

    async def forget_known_words(self, owner: str, target: str, words: list[str]) -> list[KnownWord]:
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                "delete from memory.known_words where owner = %s and target = %s and word_key = any(%s) "
                f"returning {_COLUMNS}",
                (owner, target, [word_key(w) for w in words]),
            )
            return [KnownWord(**row) for row in await cursor.fetchall()]

    async def delete_known_word(self, owner: str, word_id: str) -> bool:
        try:
            uuid.UUID(word_id)
        except ValueError:
            return False  # it cannot exist, and Postgres would answer with an error instead of no row
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                "delete from memory.known_words where owner = %s and id = %s", (owner, word_id)
            )
            return cursor.rowcount == 1

    async def delete_everything(self, owner: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute("delete from memory.known_words where owner = %s", (owner,))


class InMemoryMemoryStore:
    """The same rules as the tables, kept in dicts."""

    def __init__(self) -> None:
        self._enabled: dict[str, bool] = {}
        # One word per user, language and key, like the table's unique rule.
        self._words: dict[tuple[str, str, str], KnownWord] = {}
        self._last = datetime.min.replace(tzinfo=UTC)

    def _now(self) -> datetime:
        # Always later than the last one, so two calls in the same microsecond still have an order.
        self._last = max(datetime.now(UTC), self._last + timedelta(microseconds=1))
        return self._last

    async def is_enabled(self, owner: str) -> bool:
        return self._enabled.get(owner, True)

    async def set_enabled(self, owner: str, enabled: bool) -> None:
        self._enabled[owner] = enabled

    async def known_words(self, owner: str, target: str | None = None) -> list[KnownWord]:
        mine = [
            known
            for (its_owner, its_target, _), known in self._words.items()
            if its_owner == owner and target in (None, its_target)
        ]
        # Two sorts: the second keeps the order of the first among words of the same moment.
        return sorted(sorted(mine, key=lambda k: k.word), key=lambda k: k.created_at, reverse=True)

    async def add_known_words(self, owner: str, target: str, words: list[str]) -> list[KnownWord]:
        now, added = self._now(), []
        for word in words:
            key = (owner, target, word_key(word))
            if key not in self._words:
                self._words[key] = KnownWord(str(uuid.uuid4()), target, word.strip(), now)
                added.append(self._words[key])
        return added

    async def forget_known_words(self, owner: str, target: str, words: list[str]) -> list[KnownWord]:
        keys = {(owner, target, word_key(word)) for word in words}
        return [self._words.pop(key) for key in keys if key in self._words]

    async def delete_known_word(self, owner: str, word_id: str) -> bool:
        for key, known in self._words.items():
            if key[0] == owner and known.id == word_id:
                del self._words[key]
                return True
        return False

    async def delete_everything(self, owner: str) -> None:
        self._words = {key: known for key, known in self._words.items() if key[0] != owner}
