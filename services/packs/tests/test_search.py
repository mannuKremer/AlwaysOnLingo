"""TavilySearch against a fake transport: no network, no credits."""

import json

import httpx
import pytest

from packs.config import Settings
from packs.errors import SearchUnavailable
from packs.search import MAX_CONTENT_CHARS, TAVILY_URL, TavilySearch, make_web_search

pytestmark = pytest.mark.anyio


def tavily(handler) -> TavilySearch:
    return TavilySearch("test-key", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))


async def test_search_sends_the_query_and_returns_the_results():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(
            200,
            json={
                "results": [
                    {"title": "A page", "url": "https://example.com/a", "content": "rain on the window"},
                    {"title": "B page", "url": "https://example.com/b", "content": "x" * 5000, "score": 0.4},
                ]
            },
        )

    results = await tavily(handler).search("song lyrics")

    [request] = seen
    assert str(request.url) == TAVILY_URL
    assert request.headers["Authorization"] == "Bearer test-key"
    assert json.loads(request.content) == {"query": "song lyrics", "max_results": 3, "search_depth": "basic"}
    assert [result.title for result in results] == ["A page", "B page"]
    assert results[0].content == "rain on the window"
    assert len(results[1].content) == MAX_CONTENT_CHARS  # a long page is cut


async def test_no_results_is_an_empty_list():
    results = await tavily(lambda _: httpx.Response(200, json={"results": []})).search("nothing")
    assert results == []


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(401, json={"detail": "bad key"}),
        httpx.Response(200, text="<html>"),
        httpx.Response(200, json={}),
    ],
)
async def test_a_bad_answer_is_search_unavailable(answer):
    with pytest.raises(SearchUnavailable):
        await tavily(lambda _: answer).search("anything")


async def test_tavily_down_is_search_unavailable():
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    with pytest.raises(SearchUnavailable):
        await tavily(down).search("anything")


def test_without_a_key_there_is_no_search():
    assert make_web_search(Settings(tavily_api_key="")) is None
    assert isinstance(make_web_search(Settings(tavily_api_key="k")), TavilySearch)
