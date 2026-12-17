"""Lists: a conversation's list saved as its own thing, listed in My lists, one of them on the Lock Screen.
All free (no model is asked) and only for signed in users."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response

from ..access import Caller, get_caller
from ..conversations import ChatStorage, owned_conversation
from ..deps import get_chat
from ..lists import (
    delete_list,
    list_lists,
    lock_screen_list,
    owned_list,
    read_list,
    save_list,
    update_list,
)
from ..models import ListResponse, ListSummary, SaveListRequest, UpdateListRequest
from .chat import signed_in

router = APIRouter(prefix="/lists", tags=["lists"])

CallerDep = Annotated[Caller, Depends(get_caller)]
ChatDep = Annotated[ChatStorage, Depends(get_chat)]


@router.get("", response_model=list[ListSummary])
async def list_mine(caller: CallerDep, chat: ChatDep) -> list[ListSummary]:
    """The caller's lists, the last saved first."""
    signed_in(caller)
    return await list_lists(chat, caller.id)


@router.post(
    "",
    response_model=ListResponse,
    status_code=201,
    responses={200: {"model": ListResponse, "description": "The conversation's list, saved again."}},
)
async def save(
    request: SaveListRequest, response: Response, caller: CallerDep, chat: ChatDep
) -> ListResponse:
    """Saves the conversation's list: 201 the first time, 200 when it replaces the words of the
    list it already has. 404 when the conversation is not the caller's, 422 when its list is empty."""
    signed_in(caller)
    conversation = await owned_conversation(chat, request.conversation_id, caller.id)
    saved, created = await save_list(chat, conversation)
    if not created:
        response.status_code = 200
    return saved


# Declared before /{list_id}, which would otherwise take "lock-screen" for an id.
@router.get(
    "/lock-screen",
    response_model=ListResponse,
    responses={204: {"description": "No list is on the Lock Screen."}},
)
async def on_lock_screen(caller: CallerDep, chat: ChatDep) -> ListResponse | Response:
    """The list on the Lock Screen with every word, in one request: what the iPhone shows.
    204 when the caller has none on it, so the phone goes back to the catalog."""
    signed_in(caller)
    chosen = await lock_screen_list(chat, caller.id)
    return chosen if chosen else Response(status_code=204)


@router.get("/{list_id}", response_model=ListResponse)
async def read(list_id: str, caller: CallerDep, chat: ChatDep) -> ListResponse:
    """The list with every word."""
    signed_in(caller)
    return await read_list(chat, await owned_list(chat, list_id, caller.id))


@router.patch("/{list_id}", response_model=ListResponse)
async def update(list_id: str, request: UpdateListRequest, caller: CallerDep, chat: ChatDep) -> ListResponse:
    """Renames the list, puts it on the Lock Screen (any other comes off) or takes it off."""
    signed_in(caller)
    saved = await owned_list(chat, list_id, caller.id)
    return await update_list(chat, saved, request.title, request.on_lock_screen)


@router.delete("/{list_id}", status_code=204)
async def delete(list_id: str, caller: CallerDep, chat: ChatDep) -> Response:
    """Deletes the list and its words; the conversation it came from stays."""
    signed_in(caller)
    await delete_list(chat, await owned_list(chat, list_id, caller.id))
    return Response(status_code=204)
