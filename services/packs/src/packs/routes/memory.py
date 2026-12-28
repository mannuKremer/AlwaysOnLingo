"""Memory: what the chat remembers about the user across conversations, to see, delete and switch off.
All free (no model is asked) and only for signed in users, each with their own. It works the same while
memory is off, for the user or for everybody: what is there can always be seen and deleted."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response

from ..access import Caller, get_caller
from ..conversations import ChatStorage
from ..deps import get_chat
from ..memory import delete_known_word, read_memory
from ..models import MemoryResponse, UpdateMemoryRequest
from .chat import signed_in

router = APIRouter(prefix="/memory", tags=["memory"])

CallerDep = Annotated[Caller, Depends(get_caller)]
ChatDep = Annotated[ChatStorage, Depends(get_chat)]


@router.get("", response_model=MemoryResponse)
async def read(caller: CallerDep, chat: ChatDep) -> MemoryResponse:
    """Everything that is remembered about the caller, newest first, and their switch."""
    signed_in(caller)
    return await read_memory(chat.memory, caller.id, available=chat.memory_available)


@router.patch("", response_model=MemoryResponse)
async def update(request: UpdateMemoryRequest, caller: CallerDep, chat: ChatDep) -> MemoryResponse:
    """Turns memory on or off for the caller. Off deletes nothing."""
    signed_in(caller)
    await chat.memory.set_enabled(caller.id, request.enabled)
    return await read_memory(chat.memory, caller.id, available=chat.memory_available)


@router.delete("", status_code=204)
async def delete_all(caller: CallerDep, chat: ChatDep) -> Response:
    """Deletes everything that is remembered about the caller. The switch and the conversations stay."""
    signed_in(caller)
    await chat.memory.delete_everything(caller.id)
    return Response(status_code=204)


@router.delete("/known-words/{word_id}", status_code=204)
async def delete_word(word_id: str, caller: CallerDep, chat: ChatDep) -> Response:
    """Deletes one known word, so new conversations may offer it again."""
    signed_in(caller)
    await delete_known_word(chat.memory, caller.id, word_id)
    return Response(status_code=204)
