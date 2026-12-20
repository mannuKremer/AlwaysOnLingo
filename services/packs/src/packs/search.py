"""Web search for the chat's research step: a query in, a few short page extracts out.

Tavily searches, reads the top pages and returns, for each one, the part that answers the query (not
the whole page). Results are only read by the model during one turn; they are never stored.
"""

from dataclasses import dataclass
from typing import Protocol

import httpx

from .config import Settings
from .errors import SearchUnavailable

TAVILY_URL = "https://api.tavily.com/search"
# Three results of basic depth: one Tavily credit per search, and enough to find a text.
MAX_RESULTS = 3
# A page extract is cut to this many characters, so a long page cannot fill the model's prompt.
MAX_CONTENT_CHARS = 2000


@dataclass(frozen=True)
class SearchResult:
    title: str
    url: str
    content: str


class WebSearch(Protocol):
    async def search(self, query: str) -> list[SearchResult]: ...


class TavilySearch:
    """Tavily's search API with an API key. Any failure becomes SearchUnavailable."""

    def __init__(self, api_key: str, client: httpx.AsyncClient | None = None, timeout_seconds: float = 10):
        # A search that takes longer fails like any other: the research goes on without it.
        self._client = client or httpx.AsyncClient(timeout=timeout_seconds)
        self._headers = {"Authorization": f"Bearer {api_key}"}

    async def search(self, query: str) -> list[SearchResult]:
        try:
            response = await self._client.post(
                TAVILY_URL,
                headers=self._headers,
                json={"query": query, "max_results": MAX_RESULTS, "search_depth": "basic"},
            )
            results = response.raise_for_status().json()["results"]
            return [
                SearchResult(
                    title=str(result.get("title", "")),
                    url=str(result.get("url", "")),
                    content=str(result.get("content", ""))[:MAX_CONTENT_CHARS],
                )
                for result in results
            ]
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as error:
            raise SearchUnavailable(error) from error


def make_web_search(settings: Settings) -> WebSearch | None:
    """The search the service uses, or None without a key: the chat then answers without research."""
    if not settings.tavily_api_key:
        return None
    return TavilySearch(settings.tavily_api_key, timeout_seconds=settings.search_timeout_seconds)
