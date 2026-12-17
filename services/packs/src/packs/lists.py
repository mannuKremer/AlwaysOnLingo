"""What the web app does with lists, without HTTP: the route checks the caller; this checks ownership.

A list is saved from a conversation: the service reads the conversation's list from its own saved state,
never from the browser, so a client cannot save words the conversation does not have.
"""

from .chat import load_conversation
from .conversations import ChatStorage, Conversation
from .errors import ListNotFound, NothingToSave
from .list_store import SavedList
from .models import TITLE_MAX, ListResponse, ListSummary


def _default_title(conversation: Conversation, words: list) -> str:
    """The conversation's title, or its first words until it has one. No language is assumed."""
    if conversation.title:
        return conversation.title
    title = ", ".join(w.word for w in words[:3])
    return title if len(title) <= TITLE_MAX else title[: TITLE_MAX - 1] + "…"


def summary(saved: SavedList) -> ListSummary:
    return ListSummary(
        id=saved.id,
        title=saved.title,
        target=saved.target,
        helper=saved.helper,
        conversation_id=saved.conversation_id,
        on_lock_screen=saved.on_lock_screen,
        word_count=saved.word_count,
        preview=saved.preview,
        updated_at=saved.updated_at,
    )


async def _response(storage: ChatStorage, saved: SavedList) -> ListResponse:
    return ListResponse(**summary(saved).model_dump(), words=await storage.lists.words(saved.id))


async def save_list(storage: ChatStorage, conversation: Conversation) -> tuple[ListResponse, bool]:
    """Saves the conversation's current list: a new list the first time, new words in the same list
    afterwards (its title and its place on the Lock Screen stay). Returns it and whether it is new."""
    state = await load_conversation(storage.graph, conversation.id) or {}
    words = state.get("words", [])
    if not words:
        raise NothingToSave(conversation.id)
    saved, created = await storage.lists.save(
        conversation.owner,
        conversation.id,
        conversation.target,
        conversation.helper,
        _default_title(conversation, words),
        words,
    )
    return await _response(storage, saved), created


async def owned_list(storage: ChatStorage, list_id: str, owner: str) -> SavedList:
    """The list, only when it belongs to this caller; otherwise ListNotFound."""
    saved = await storage.lists.get(list_id)
    if saved is None or saved.owner != owner:
        raise ListNotFound(list_id)
    return saved


async def list_lists(storage: ChatStorage, owner: str) -> list[ListSummary]:
    """The caller's lists, the last saved first."""
    return [summary(p) for p in await storage.lists.list(owner)]


async def read_list(storage: ChatStorage, saved: SavedList) -> ListResponse:
    return await _response(storage, saved)


async def update_list(
    storage: ChatStorage, saved: SavedList, title: str | None, on_lock_screen: bool | None
) -> ListResponse:
    """A rename, the Lock Screen, or both. Neither moves it in My lists."""
    if title is not None:
        await storage.lists.rename(saved.id, title)
    if on_lock_screen is not None:
        await storage.lists.set_lock_screen(saved.owner, saved.id, on_lock_screen)
    return await _response(storage, await storage.lists.get(saved.id) or saved)


async def delete_list(storage: ChatStorage, saved: SavedList) -> None:
    """Deletes the list and its words. Its conversation, if it still exists, stays."""
    await storage.lists.delete(saved.id)


async def lock_screen_list(storage: ChatStorage, owner: str) -> ListResponse | None:
    """The list the caller put on the Lock Screen, with every word; None when there is none."""
    chosen = next((saved for saved in await storage.lists.list(owner) if saved.on_lock_screen), None)
    return await _response(storage, chosen) if chosen else None
