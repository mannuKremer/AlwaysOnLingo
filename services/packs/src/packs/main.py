"""HTTP entry point: the app, its middleware, the routers and how logic errors become answers.
Run locally with: uv run uvicorn packs.main:app --reload"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .config import get_settings
from .conversations import open_chat_storage
from .errors import ConversationNotFound, ListNotFound, MemoryNotFound, ModelUnavailable, NothingToSave
from .models import ModelFailure
from .routes import chat, lists, look, memory, transcriptions, words
from .tracing import configure_tracing

# Python shows only warnings unless told otherwise. Our own modules also say how long things took; the
# libraries stay at warnings, since httpx would log every address it calls.
logging.basicConfig(format="%(levelname)s:     %(message)s")
logging.getLogger("packs").setLevel(logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_tracing(settings)
    # Opened once for the whole service: the database connections and the chat graph (deps.get_chat).
    app.state.chat = await open_chat_storage(
        settings.chat_database_url, memory_enabled=settings.memory_enabled
    )
    yield
    await app.state.chat.close()


app = FastAPI(
    title="AlwaysOnLingo packs",
    description="Turns what a user writes into words to learn, checked against the verified catalog.",
    version="0.1.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def strip_api_prefix(request: Request, call_next):
    """The web app calls /api/...: in development a proxy drops the prefix, but Firebase Hosting
    forwards the path unchanged. Both reach the same routes."""
    path = request.scope["path"]
    if path == "/api" or path.startswith("/api/"):
        request.scope["path"] = path[len("/api") :] or "/"
    return await call_next(request)


@app.exception_handler(ModelUnavailable)
async def model_unavailable(_: Request, error: ModelUnavailable) -> JSONResponse:
    # The provider is busy or failed: a 503 tells the client it may retry, unlike a 500. The problem
    # tells it whether waiting or asking another way helps.
    body = ModelFailure(detail=str(error), problem=error.problem)
    return JSONResponse(status_code=503, content=body.model_dump())


@app.exception_handler(ConversationNotFound)
async def conversation_not_found(_: Request, error: ConversationNotFound) -> JSONResponse:
    # 404 also for someone else's conversation: a 403 would say that it exists.
    return JSONResponse(status_code=404, content={"detail": str(error)})


@app.exception_handler(ListNotFound)
async def list_not_found(_: Request, error: ListNotFound) -> JSONResponse:
    # 404 also for someone else's list, like a conversation.
    return JSONResponse(status_code=404, content={"detail": str(error)})


@app.exception_handler(MemoryNotFound)
async def memory_not_found(_: Request, error: MemoryNotFound) -> JSONResponse:
    # 404 also for someone else's memory, like a conversation.
    return JSONResponse(status_code=404, content={"detail": str(error)})


@app.exception_handler(NothingToSave)
async def nothing_to_save(_: Request, error: NothingToSave) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(error)})


app.include_router(words.router)
app.include_router(look.router)
app.include_router(chat.router)
app.include_router(lists.router)
app.include_router(memory.router)
app.include_router(transcriptions.router)
