"""HTTP entry point: the app, its middleware, the routers and how logic errors become answers.
Run locally with: uv run uvicorn packs.main:app --reload"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .config import get_settings
from .errors import ModelUnavailable
from .routes import look, words
from .tracing import configure_tracing


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_tracing(get_settings())
    yield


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
    # The provider is busy or failed: a 503 tells the client it may retry, unlike a 500.
    return JSONResponse(status_code=503, content={"detail": str(error)})


app.include_router(words.router)
app.include_router(look.router)
