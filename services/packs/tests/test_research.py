"""The research loop with a scripted tool calling model and a fake search: no network, no credits."""

from typing import TypedDict

import pytest
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph

from packs.config import Settings
from packs.errors import SearchUnavailable
from packs.research import MAX_SEARCHES, NO_SEARCHES, SEARCH_FAILED, Researcher, build_researcher
from packs.search import SearchResult

pytestmark = pytest.mark.anyio

PAGE_TEXT = "rain on the window, a yellow street lamp"


class FakeToolModel:
    """Answers with the next scripted message and keeps what it was shown. bind_tools changes nothing."""

    def __init__(self, *replies: AIMessage):
        self.replies = list(replies)
        self.seen: list[list[BaseMessage]] = []

    def bind_tools(self, tools):
        return self

    async def ainvoke(self, messages):
        self.seen.append(list(messages))
        return self.replies.pop(0)


class FakeSearch:
    def __init__(self, fail: bool = False):
        self.queries: list[str] = []
        self.fail = fail

    async def search(self, query: str) -> list[SearchResult]:
        self.queries.append(query)
        if self.fail:
            raise SearchUnavailable(RuntimeError("down"))
        return [SearchResult(title="Song", url="https://example.com/song", content=PAGE_TEXT)]


def search_call(query: str, call_id: str = "1") -> AIMessage:
    return AIMessage("", tool_calls=[{"name": "web_search", "args": {"query": query}, "id": call_id}])


def tool_results(model: FakeToolModel) -> list[str]:
    return [m.content for m in model.seen[-1] if isinstance(m, ToolMessage)]


async def test_searches_then_returns_the_notes():
    model = FakeToolModel(search_call("rain song lyrics"), AIMessage("About rain. Words: rain, window"))
    search = FakeSearch()
    notes = await Researcher(model, search).research("words from the rain song", "", "Russian")
    assert notes == "About rain. Words: rain, window"
    assert search.queries == ["rain song lyrics"]
    # The page reached the model as data inside <page>.
    [page] = tool_results(model)
    assert "<page title='Song'" in page and PAGE_TEXT in page


async def test_no_search_means_no_notes():
    model = FakeToolModel(AIMessage(""))
    assert await Researcher(model, FakeSearch()).research("hello", "", "Russian") is None


async def test_the_budget_refuses_a_fourth_search():
    model = FakeToolModel(
        *(search_call(f"query {n}", str(n)) for n in range(MAX_SEARCHES + 1)),
        AIMessage("notes"),
    )
    search = FakeSearch()
    notes = await Researcher(model, search).research("a song", "", "Russian")
    assert notes == "notes"
    assert len(search.queries) == MAX_SEARCHES
    assert tool_results(model)[-1] == NO_SEARCHES


async def test_an_empty_quota_stops_the_search():
    async def quota_used_up() -> bool:
        return False

    model = FakeToolModel(search_call("song lyrics"), AIMessage("nothing found"))
    search = FakeSearch()
    await Researcher(model, search).research("a song", "", "Russian", allow_search=quota_used_up)
    assert search.queries == []
    assert tool_results(model) == [NO_SEARCHES]


async def test_a_failed_search_tells_the_model_and_goes_on():
    model = FakeToolModel(search_call("song lyrics"), AIMessage("Nothing useful was found."))
    notes = await Researcher(model, FakeSearch(fail=True)).research("a song", "", "Russian")
    assert tool_results(model) == [SEARCH_FAILED]
    assert notes == "Nothing useful was found."


async def test_a_model_that_never_stops_gives_no_notes():
    model = FakeToolModel(*(search_call(f"q{n}", str(n)) for n in range(20)))
    assert await Researcher(model, FakeSearch()).research("a song", "", "Russian") is None


async def test_pages_are_never_saved_by_the_calling_graph():
    """Called inside a node of a graph with a checkpointer, as the chat will call it."""
    model = FakeToolModel(search_call("song lyrics"), AIMessage("short notes"))
    researcher = Researcher(model, FakeSearch())

    class State(TypedDict):
        notes: str

    async def node(state: State) -> dict:
        return {"notes": await researcher.research("a song", "", "Russian") or ""}

    builder = StateGraph(State)
    builder.add_node("respond", node)
    builder.add_edge(START, "respond")
    saver = InMemorySaver()
    graph = builder.compile(checkpointer=saver)
    state = await graph.ainvoke({"notes": ""}, {"configurable": {"thread_id": "t1"}})

    assert state["notes"] == "short notes"
    saved = repr(saver.storage) + repr(saver.writes) + repr(saver.blobs)
    assert "short notes" in saved  # the parent's own state is saved
    assert PAGE_TEXT not in saved  # the page the loop read is not


def test_research_needs_a_search_key_and_openrouter():
    assert build_researcher(Settings(tavily_api_key="", openrouter_api_key="k")) is None
    assert build_researcher(Settings(tavily_api_key="t", openrouter_api_key="")) is None
    assert isinstance(build_researcher(Settings(tavily_api_key="t", openrouter_api_key="k")), Researcher)
