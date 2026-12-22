"""The research loop with a scripted tool calling model, a fake notes model and a fake search: no network,
no credits."""

import asyncio
from typing import TypedDict

import pytest
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph

from packs.config import Settings
from packs.errors import SearchUnavailable
from packs.models import ResearchNotes
from packs.research import (
    MAX_NOTE_WORDS,
    MAX_SEARCHES,
    NO_SEARCHES,
    SEARCH_FAILED,
    Researcher,
    build_researcher,
    format_notes,
    needs_research,
)
from packs.search import SearchResult

pytestmark = pytest.mark.anyio

PAGE_TEXT = "rain on the window, a yellow street lamp"
DONE = AIMessage("done")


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


class FakeNotesModel:
    model_name = "fake-notes"

    def __init__(self, notes: ResearchNotes | Exception | None = None):
        self.notes = notes or ResearchNotes(
            about="A song about rain", source="https://example.com/song", words=[]
        )
        self.prompts: list[str] = []

    async def answer(self, prompt: str) -> ResearchNotes:
        self.prompts.append(prompt)
        if isinstance(self.notes, Exception):
            raise self.notes
        return self.notes


class FakeSearch:
    def __init__(self, fail: bool = False):
        self.queries: list[str] = []
        self.fail = fail

    async def search(self, query: str) -> list[SearchResult]:
        self.queries.append(query)
        if self.fail:
            raise SearchUnavailable(RuntimeError("down"))
        return [SearchResult(title="Song", url="https://example.com/song", content=PAGE_TEXT)]


def notes(*words: str) -> ResearchNotes:
    return ResearchNotes(about="A song about rain", source="https://example.com/song", words=list(words))


def search_call(query: str, call_id: str = "1") -> AIMessage:
    return AIMessage("", tool_calls=[{"name": "web_search", "args": {"query": query}, "id": call_id}])


def tool_results(model: FakeToolModel) -> list[str]:
    return [m.content for m in model.seen[-1] if isinstance(m, ToolMessage)]


async def test_searches_then_writes_structured_notes_from_the_pages():
    model = FakeToolModel(search_call("rain song lyrics"), DONE)
    notes_model = FakeNotesModel(notes("rain", "window"))
    search = FakeSearch()
    result = await Researcher(model, notes_model, search).research("words from the rain song", "", "Russian")
    assert search.queries == ["rain song lyrics"]
    # The page reached both models as data inside <page>.
    [page] = tool_results(model)
    assert "<page title='Song'" in page and PAGE_TEXT in page
    assert PAGE_TEXT in notes_model.prompts[0]
    assert result == (
        "About: A song about rain\nSource: https://example.com/song\nWords found in the text: rain, window"
    )


async def test_no_search_means_no_notes_and_no_second_call():
    notes_model = FakeNotesModel(notes("rain"))
    assert (
        await Researcher(FakeToolModel(DONE), notes_model, FakeSearch()).research("hello", "", "Ru") is None
    )
    assert notes_model.prompts == []


async def test_nothing_found_means_no_notes():
    model = FakeToolModel(search_call("song lyrics"), DONE)
    assert await Researcher(model, FakeNotesModel(notes()), FakeSearch()).research("a song", "", "Ru") is None


def test_notes_keep_only_short_expressions():
    """A copied line cannot reach the chat, whatever the notes model returns."""
    found = notes("rain", "  street   lamp ", "rain", "the whole first line of the song", "")
    assert format_notes(found).endswith("Words found in the text: rain, street lamp")
    many = format_notes(notes(*(f"w{n}" for n in range(MAX_NOTE_WORDS + 10))))
    assert many.count(",") == MAX_NOTE_WORDS - 1
    assert format_notes(notes("a line that is far too long")) is None


async def test_the_budget_refuses_a_fourth_search():
    model = FakeToolModel(*(search_call(f"query {n}", str(n)) for n in range(MAX_SEARCHES + 1)), DONE)
    search = FakeSearch()
    result = await Researcher(model, FakeNotesModel(notes("rain")), search).research("a song", "", "Ru")
    assert result is not None
    assert len(search.queries) == MAX_SEARCHES
    assert tool_results(model)[-1] == NO_SEARCHES


async def test_an_empty_quota_stops_the_search():
    async def quota_used_up() -> bool:
        return False

    model = FakeToolModel(search_call("song lyrics"), DONE)
    search = FakeSearch()
    researcher = Researcher(model, FakeNotesModel(notes("rain")), search)
    assert await researcher.research("a song", "", "Ru", allow_search=quota_used_up) is None
    assert search.queries == []
    assert tool_results(model) == [NO_SEARCHES]


async def test_a_failed_search_ends_the_searching():
    """Seen in production: a bad key failed three searches in a row and cost about 8 seconds."""
    model = FakeToolModel(search_call("song lyrics", "1"), search_call("song text", "2"), DONE)
    search = FakeSearch(fail=True)
    researcher = Researcher(model, FakeNotesModel(notes("rain")), search)
    assert await researcher.research("a song", "", "Ru") is None  # no page, so no notes
    assert search.queries == ["song lyrics"]  # the second query never reached the search
    assert tool_results(model) == [SEARCH_FAILED, NO_SEARCHES]


async def test_a_failed_notes_call_gives_no_notes():
    model = FakeToolModel(search_call("song lyrics"), DONE)
    researcher = Researcher(model, FakeNotesModel(RuntimeError("busy")), FakeSearch())
    assert await researcher.research("a song", "", "Ru") is None


class HangingSearch(FakeSearch):
    async def search(self, query: str) -> list[SearchResult]:
        await asyncio.sleep(5)
        return await super().search(query)


async def test_research_past_its_budget_gives_no_notes():
    model = FakeToolModel(search_call("song lyrics"), DONE)
    researcher = Researcher(model, FakeNotesModel(notes("rain")), HangingSearch(), timeout_seconds=0.05)
    assert await researcher.research("a song", "", "Ru") is None


async def test_a_model_that_never_stops_gives_no_notes():
    model = FakeToolModel(*(search_call(f"q{n}", str(n)) for n in range(20)))
    assert (
        await Researcher(model, FakeNotesModel(notes("rain")), FakeSearch()).research("a song", "", "Ru")
        is None
    )


async def test_pages_are_never_saved_by_the_calling_graph():
    """Called inside a node of a graph with a checkpointer, as the chat calls it."""
    model = FakeToolModel(search_call("song lyrics"), DONE)
    researcher = Researcher(model, FakeNotesModel(notes("rain")), FakeSearch())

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

    assert "rain" in state["notes"]
    saved = repr(saver.storage) + repr(saver.writes) + repr(saver.blobs)
    assert "Words found in the text: rain" in saved  # the parent's own state is saved
    assert PAGE_TEXT not in saved  # the page the loop read is not


def test_research_needs_a_search_key_and_openrouter():
    assert build_researcher(Settings(_env_file=None, tavily_api_key="", openrouter_api_key="k")) is None
    assert build_researcher(Settings(_env_file=None, tavily_api_key="t", openrouter_api_key="")) is None
    assert isinstance(
        build_researcher(Settings(_env_file=None, tavily_api_key="t", openrouter_api_key="k")), Researcher
    )


@pytest.mark.parametrize(
    "request_text",
    ["I know офис", "more spoken", "harder", "fewer about food", "עוד מילים", "more words I can use"],
)
def test_a_short_edit_needs_no_research(request_text):
    assert not needs_research(request_text, first_message=False, researched_before=False)


@pytest.mark.parametrize(
    "request_text",
    [
        "words from Bohemian Rhapsody",  # a capital after the first word
        'words from "Yesterday"',  # quote marks
        "מילים מ״השיר״ «Дождь»",
        "now give me words from the song my grandmother used to sing",  # long
    ],
)
def test_a_name_quotes_or_a_long_message_may_need_research(request_text):
    assert needs_research(request_text, first_message=False, researched_before=False)


def test_the_first_message_and_a_follow_up_to_research_always_may_need_it():
    assert needs_research("hi", first_message=True, researched_before=False)
    assert needs_research("more", first_message=False, researched_before=True)
