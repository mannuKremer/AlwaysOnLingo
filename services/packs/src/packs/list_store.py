"""Where lists live: the lists of words saved from conversations ("My lists" in the web app).

With CHAT_DATABASE_URL set, in Postgres, in the schema `lists` (migration 20261124120000_packs), reached
through the chat's pool as the role packs_chat. Without it (tests, or a quick local run), in memory.

A list is a snapshot of a conversation's list: saving copies the words, and later turns change nothing
until the user saves again. No HTTP and no ownership checks here: lists.py does those.
"""

import uuid
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from typing import Protocol

from psycopg_pool import AsyncConnectionPool

from .models import ListPreviewWord, SuggestedWord

# A card in My lists shows this many words, then "and N more".
PREVIEW_SIZE = 6


@dataclass(frozen=True)
class SavedList:
    """A list without its words: what a card in My lists needs. The words come from ListStore.words."""

    id: str
    owner: str  # 'user:<uuid>', the caller id of access.py
    title: str
    target: str
    helper: str
    conversation_id: str | None  # None once its conversation was deleted
    on_lock_screen: bool
    updated_at: datetime  # the last save; a rename or the Lock Screen does not move it
    word_count: int
    preview: list[ListPreviewWord]  # the first PREVIEW_SIZE words


class ListStore(Protocol):
    async def save(
        self,
        owner: str,
        conversation_id: str,
        target: str,
        helper: str,
        title: str,
        words: list[SuggestedWord],
    ) -> tuple[SavedList, bool]:
        """Creates the conversation's list, or replaces the words of the one it has (keeping its title
        and its place on the Lock Screen). Returns the list and whether it was created."""
        ...

    async def get(self, list_id: str) -> SavedList | None: ...

    async def for_conversation(self, conversation_id: str) -> SavedList | None: ...

    async def words(self, list_id: str) -> list[SuggestedWord]: ...

    async def list(self, owner: str) -> list[SavedList]: ...

    async def rename(self, list_id: str, title: str) -> None: ...

    async def set_lock_screen(self, owner: str, list_id: str, on: bool) -> None:
        """Puts this list on the Lock Screen (taking any other of the owner's off) or takes it off."""
        ...

    async def delete(self, list_id: str) -> None: ...

    async def detach_conversation(self, conversation_id: str) -> None:
        """Its conversation is being deleted: the list stays, without the link."""
        ...


def _is_uuid(value: str) -> bool:
    try:
        uuid.UUID(value)
    except ValueError:
        return False
    return True


# The list's own columns, its number of words and the first ones, in one row. The two subqueries run
# per list; the primary key of list_words, (list_id, position), finds a list's words without a scan.
_HEADER = f"""
    p.id::text, p.owner, p.title, p.target, p.helper, p.conversation_id::text, p.on_lock_screen,
    p.updated_at,
    (select count(*) from lists.list_words i where i.list_id = p.id)::int as word_count,
    coalesce(
      (select json_agg(json_build_object('word', i.word, 'translation', i.translation) order by i.position)
       from lists.list_words i where i.list_id = p.id and i.position < {PREVIEW_SIZE}),
      '[]'::json
    ) as preview
"""

_WORD_COLUMNS = "concept_id, word, translation, transliteration, level, verified, reason"


def _saved(row: dict) -> SavedList:
    # json_agg comes back as a list of dicts; the preview's own model checks them.
    return SavedList(**{**row, "preview": [ListPreviewWord(**word) for word in row["preview"]]})


class PostgresListStore:
    """The tables lists.lists and lists.list_words."""

    def __init__(self, pool: AsyncConnectionPool):
        self._pool = pool

    async def save(
        self,
        owner: str,
        conversation_id: str,
        target: str,
        helper: str,
        title: str,
        words: list[SuggestedWord],
    ) -> tuple[SavedList, bool]:
        # One transaction: the list and its words change together, or not at all, and nobody reads a
        # list whose old words are deleted and new ones not yet written.
        async with self._pool.connection() as conn, conn.transaction():
            # An upsert: insert, or when this conversation already has a list (its unique column),
            # update that one instead. Both default to now() in a new row, so created_at = updated_at
            # says it was just created.
            cursor = await conn.execute(
                "insert into lists.lists (owner, title, target, helper, conversation_id) "
                "values (%s, %s, %s, %s, %s) "
                "on conflict (conversation_id) do update set updated_at = now() "
                "returning id::text, created_at = updated_at as created",
                (owner, title, target, helper, conversation_id),
            )
            row = await cursor.fetchone()
            await conn.execute("delete from lists.list_words where list_id = %s", (row["id"],))
            async with conn.cursor() as cursor_words:
                await cursor_words.executemany(
                    f"insert into lists.list_words (list_id, position, {_WORD_COLUMNS}) "
                    "values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [
                        (
                            row["id"],
                            position,
                            w.concept_id,
                            w.word,
                            w.translation,
                            w.transliteration,
                            w.level,
                            w.verified,
                            w.reason,
                        )
                        for position, w in enumerate(words)
                    ],
                )
            cursor = await conn.execute(f"select {_HEADER} from lists.lists p where p.id = %s", (row["id"],))
            return _saved(await cursor.fetchone()), row["created"]

    async def get(self, list_id: str) -> SavedList | None:
        if not _is_uuid(list_id):
            return None
        async with self._pool.connection() as conn:
            cursor = await conn.execute(f"select {_HEADER} from lists.lists p where p.id = %s", (list_id,))
            row = await cursor.fetchone()
            return _saved(row) if row else None

    async def for_conversation(self, conversation_id: str) -> SavedList | None:
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                f"select {_HEADER} from lists.lists p where p.conversation_id = %s", (conversation_id,)
            )
            row = await cursor.fetchone()
            return _saved(row) if row else None

    async def words(self, list_id: str) -> list[SuggestedWord]:
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                f"select {_WORD_COLUMNS} from lists.list_words where list_id = %s order by position",
                (list_id,),
            )
            return [SuggestedWord(**row) for row in await cursor.fetchall()]

    async def list(self, owner: str) -> list[SavedList]:
        async with self._pool.connection() as conn:
            cursor = await conn.execute(
                f"select {_HEADER} from lists.lists p where p.owner = %s order by p.updated_at desc",
                (owner,),
            )
            return [_saved(row) for row in await cursor.fetchall()]

    async def rename(self, list_id: str, title: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute("update lists.lists set title = %s where id = %s", (title, list_id))

    async def set_lock_screen(self, owner: str, list_id: str, on: bool) -> None:
        async with self._pool.connection() as conn, conn.transaction():
            # Locks the owner's lists until the end of the transaction, so two requests of the same
            # user (two tabs) wait for each other instead of both passing the unique index's check.
            await conn.execute("select 1 from lists.lists where owner = %s for update", (owner,))
            if on:
                # Off first, then on: the unique index is checked row by row (see the pgTAP test).
                await conn.execute(
                    "update lists.lists set on_lock_screen = false where owner = %s and on_lock_screen",
                    (owner,),
                )
            await conn.execute("update lists.lists set on_lock_screen = %s where id = %s", (on, list_id))

    async def delete(self, list_id: str) -> None:
        # Its words go with it: on delete cascade.
        async with self._pool.connection() as conn:
            await conn.execute("delete from lists.lists where id = %s", (list_id,))

    async def detach_conversation(self, conversation_id: str) -> None:
        # Nothing to do: the foreign key's `on delete set null` does it when the conversation is deleted.
        pass


class InMemoryListStore:
    """The same rules as the tables, kept in dicts: one list per conversation, one on the Lock Screen."""

    def __init__(self) -> None:
        self._lists: dict[str, SavedList] = {}
        self._words: dict[str, list[SuggestedWord]] = {}
        self._last = datetime.min.replace(tzinfo=UTC)

    def _now(self) -> datetime:
        self._last = max(datetime.now(UTC), self._last + timedelta(microseconds=1))
        return self._last

    def _with_words(self, saved: SavedList, words: list[SuggestedWord]) -> SavedList:
        self._words[saved.id] = list(words)
        preview = [ListPreviewWord(word=w.word, translation=w.translation) for w in words[:PREVIEW_SIZE]]
        return replace(saved, word_count=len(words), preview=preview)

    async def save(
        self,
        owner: str,
        conversation_id: str,
        target: str,
        helper: str,
        title: str,
        words: list[SuggestedWord],
    ) -> tuple[SavedList, bool]:
        existing = await self.for_conversation(conversation_id)
        if existing:
            saved = self._with_words(replace(existing, updated_at=self._now()), words)
        else:
            new = SavedList(
                str(uuid.uuid4()), owner, title, target, helper, conversation_id, False, self._now(), 0, []
            )
            saved = self._with_words(new, words)
        self._lists[saved.id] = saved
        return saved, existing is None

    async def get(self, list_id: str) -> SavedList | None:
        return self._lists.get(list_id)

    async def for_conversation(self, conversation_id: str) -> SavedList | None:
        return next((p for p in self._lists.values() if p.conversation_id == conversation_id), None)

    async def words(self, list_id: str) -> list[SuggestedWord]:
        return list(self._words.get(list_id, []))

    async def list(self, owner: str) -> list[SavedList]:
        mine = [p for p in self._lists.values() if p.owner == owner]
        return sorted(mine, key=lambda p: p.updated_at, reverse=True)

    async def rename(self, list_id: str, title: str) -> None:
        if saved := self._lists.get(list_id):
            self._lists[list_id] = replace(saved, title=title)

    async def set_lock_screen(self, owner: str, list_id: str, on: bool) -> None:
        for saved in list(self._lists.values()):
            if saved.owner == owner and (saved.id == list_id or on):
                self._lists[saved.id] = replace(saved, on_lock_screen=on and saved.id == list_id)

    async def delete(self, list_id: str) -> None:
        self._lists.pop(list_id, None)
        self._words.pop(list_id, None)

    async def detach_conversation(self, conversation_id: str) -> None:
        if saved := await self.for_conversation(conversation_id):
            self._lists[saved.id] = replace(saved, conversation_id=None)
