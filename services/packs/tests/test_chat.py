"""The chat graph, without network or database: a scripted fake model and LangGraph's InMemorySaver."""

import asyncio
from dataclasses import replace

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from test_suggest import CATALOG
from test_suggest import word as suggested

from packs.chat import (
    KNOWN_IN_PROMPT,
    MAX_WORDS,
    ChatContext,
    StepProgress,
    WordFound,
    build_chat_graph,
    load_conversation,
    run_turn,
)
from packs.errors import ModelUnavailable
from packs.models import ModelChatAnswer, ModelChatWord, ModelComparison, ModelKnownWord

pytestmark = pytest.mark.anyio


class FakeChatModel:
    """Answers with the next scripted answer (or raises it, when it is an exception) and keeps prompts."""

    model_name = "fake"

    def __init__(self, *answers: ModelChatAnswer | Exception):
        self.answers = list(answers)
        self.prompts: list[str] = []

    async def answer(self, prompt: str, on_partial=None) -> ModelChatAnswer:
        self.prompts.append(prompt)
        next_answer = self.answers.pop(0)
        if isinstance(next_answer, Exception):
            raise next_answer
        if on_partial:
            # As a streaming model would: the answer grows one word of add at a time.
            whole = next_answer.model_dump()
            for written in range(len(whole["add"]) + 1):
                on_partial({**whole, "add": whole["add"][:written]})
        return next_answer


class SlowChatModel(FakeChatModel):
    """A model that takes this many seconds before each answer, like a provider that hangs."""

    def __init__(self, *answers: ModelChatAnswer | Exception, delay: float):
        super().__init__(*answers)
        self.delay = delay

    async def answer(self, prompt: str, on_partial=None) -> ModelChatAnswer:
        await asyncio.sleep(self.delay)
        return await super().answer(prompt, on_partial)


class FakeResearcher:
    """Returns fixed notes after asking allow_search for each of its pretend searches."""

    def __init__(self, notes: str | None, searches: int = 1):
        self.notes = notes
        self.searches = searches
        self.made = 0
        self.requests: list[tuple[str, str, str]] = []

    async def research(self, request, history, target, allow_search=None):
        self.requests.append((request, history, target))
        for _ in range(self.searches):
            if allow_search and not await allow_search():
                break
            self.made += 1
        return self.notes


def answer(
    message: str = "ok",
    add: list[ModelChatWord] | None = None,
    remove: list[str] | None = None,
    known: list[str | tuple[str, str]] | None = None,  # a word, or what the user wrote and the word
    not_known: list[str] | None = None,
    title: str | None = None,
    compare: list[ModelComparison] | None = None,
) -> ModelChatAnswer:
    return ModelChatAnswer(
        message=message,
        add=add or [],
        remove=remove or [],
        known=[
            ModelKnownWord(said=said, word=text)
            for said, text in ((k, k) if isinstance(k, str) else k for k in known or [])
        ],
        not_known=not_known or [],
        title=title,
        compare=compare or [],
    )


def word(text: str, translation: str, english: str, level: int = 2, group: str = "At work") -> ModelChatWord:
    """A word as the chat's model writes it: like /suggest's, in a situation."""
    return ModelChatWord(**suggested(text, translation, english, level).model_dump(), group=group)


OFFICE = word("офис", "משרד", "office")  # in the catalog
SALARY = word("зарплата", "משכורת", "salary")  # in the catalog
BOSS = word("начальник", "בוס", "boss")  # not in the catalog: generated
MEETING = word("встреча", "פגישה", "meeting")  # not in the catalog


def setup(*answers: ModelChatAnswer | Exception, researcher=None, saver=None, needs_title=False):
    model = FakeChatModel(*answers)
    graph = build_chat_graph(saver or InMemorySaver())
    context = ChatContext(
        target="ru",
        helper="he",
        level=None,
        locale="en",
        catalog=CATALOG,
        model=model,
        researcher=researcher,
        needs_title=needs_title,
    )
    return graph, context, model


NOTES = "A song about rain. Words found: дождь, окно"


async def test_research_notes_reach_the_prompt_of_their_turn_only():
    researcher = FakeResearcher(NOTES)
    saver = InMemorySaver()
    graph, context, model = setup(
        answer(add=[OFFICE]), answer(add=[BOSS]), researcher=researcher, saver=saver
    )
    await run_turn(graph, "c1", "words from the rain song", context)
    assert f"<notes>\n{NOTES}\n</notes>" in model.prompts[0]
    assert researcher.requests == [("words from the rain song", "", "Russian")]

    researcher.notes = None  # the next turn finds nothing
    await run_turn(graph, "c1", "more", context)
    assert "<notes>" not in model.prompts[1]
    # The history goes to the research too, so "more from that song" can be understood.
    assert "User: words from the rain song" in researcher.requests[1][1]
    # Notes live only in a prompt: nothing of them is saved with the conversation.
    assert NOTES not in repr(saver.storage) + repr(saver.writes) + repr(saver.blobs)


async def test_a_short_edit_skips_research_unless_the_last_reply_used_it():
    researcher = FakeResearcher(None)
    graph, context, model = setup(
        answer(add=[OFFICE]),
        answer(known=["офис"]),
        answer(add=[BOSS]),
        answer(add=[MEETING]),
        researcher=researcher,
    )
    await run_turn(graph, "c1", "a new job in Moscow", context)
    await run_turn(graph, "c1", "I know офис", context)
    # The first message always asks; a short edit of a list built without notes does not.
    assert [request for request, _, _ in researcher.requests] == ["a new job in Moscow"]

    researcher.notes = NOTES
    await run_turn(graph, "c1", "words from the song Rain", context)  # a capital: maybe a title
    researcher.notes = None
    await run_turn(graph, "c1", "more", context)  # the last reply used notes: research again
    assert [request for request, _, _ in researcher.requests][1:] == ["words from the song Rain", "more"]


async def test_a_skipped_research_reports_no_research_step():
    graph, context, _ = setup(answer(add=[OFFICE]), answer(add=[BOSS]), researcher=FakeResearcher(None))
    await run_turn(graph, "c1", "a new job", context)
    steps: list = []
    await run_turn(graph, "c1", "more", context, on_progress=steps.append)
    assert [s.step for s in steps if isinstance(s, StepProgress) and not s.finished] == ["choose", "check"]


async def test_without_a_researcher_there_are_no_notes():
    graph, context, model = setup(answer(add=[OFFICE]))
    await run_turn(graph, "c1", "words from the rain song", context)
    assert "<notes>" not in model.prompts[0]


async def test_first_turn_builds_the_list_through_the_catalog():
    graph, context, _ = setup(answer("Words for work", add=[OFFICE, BOSS]))
    result = await run_turn(graph, "c1", "a new job in Moscow", context)
    assert result.message == "Words for work"
    assert [(w.word, w.verified) for w in result.words] == [("офис", True), ("начальник", False)]
    assert result.added == ["офис", "начальник"]
    assert result.removed == []


async def test_i_know_removes_the_word_and_keeps_it_out():
    graph, context, model = setup(
        answer(add=[OFFICE, BOSS, SALARY]),
        answer("Removed офис", known=["офис"]),
        # Even if the model offers it again, the code keeps a known word out.
        answer(add=[OFFICE, MEETING]),
    )
    await run_turn(graph, "c1", "a new job", context)
    second = await run_turn(graph, "c1", "I know офис", context)
    assert [w.word for w in second.words] == ["начальник", "зарплата"]
    assert second.removed == ["офис"]

    third = await run_turn(graph, "c1", "more please", context)
    assert [w.word for w in third.words] == ["начальник", "зарплата", "встреча"]
    assert third.added == ["встреча"]
    assert "Words they already know (never add these): офис" in model.prompts[2]


async def test_only_what_the_model_names_changes():
    graph, context, _ = setup(
        answer(add=[OFFICE, BOSS, SALARY]),
        answer("Swapped one", remove=["начальник"], add=[MEETING]),
    )
    await run_turn(graph, "c1", "a new job", context)
    result = await run_turn(graph, "c1", "something more spoken", context)
    assert [w.word for w in result.words] == ["офис", "зарплата", "встреча"]
    assert (result.added, result.removed) == (["встреча"], ["начальник"])


async def test_a_vague_message_changes_nothing():
    graph, context, _ = setup(answer(add=[OFFICE]), answer("What situation are you preparing for?"))
    await run_turn(graph, "c1", "a new job", context)
    result = await run_turn(graph, "c1", "hello", context)
    assert result.message == "What situation are you preparing for?"
    assert [w.word for w in result.words] == ["офис"]
    assert (result.added, result.removed) == ([], [])


async def test_a_failed_turn_leaves_no_trace():
    graph, context, model = setup(answer(add=[OFFICE]), RuntimeError("provider down"), answer(add=[SALARY]))
    await run_turn(graph, "c1", "a new job", context)
    with pytest.raises(ModelUnavailable):
        await run_turn(graph, "c1", "more words", context)
    await run_turn(graph, "c1", "more words", context)

    state = await load_conversation(graph, "c1")
    assert [m.content for m in state["messages"]] == ["a new job", "ok", "more words", "ok"]
    # The retry saw the conversation once, not with the failed message twice.
    assert model.prompts[2].count("more words") == 1


async def test_a_turn_past_its_budget_stops_and_leaves_no_trace():
    graph, context, model = setup(answer(add=[OFFICE]), answer(add=[SALARY]))
    await run_turn(graph, "c1", "a new job", context)
    slow = replace(context, model=SlowChatModel(answer(add=[MEETING]), delay=5), time_limit=0.05)
    with pytest.raises(TimeoutError):
        await run_turn(graph, "c1", "more words", slow)
    await run_turn(graph, "c1", "more words", context)

    state = await load_conversation(graph, "c1")
    assert [m.content for m in state["messages"]] == ["a new job", "ok", "more words", "ok"]
    assert [w.word for w in state["words"]] == ["офис", "зарплата"]
    assert model.prompts[1].count("more words") == 1


async def test_conversations_do_not_mix():
    graph, context, _ = setup(answer(add=[OFFICE]), answer(add=[SALARY]))
    await run_turn(graph, "a", "a new job", context)
    result = await run_turn(graph, "b", "money", context)
    assert [w.word for w in result.words] == ["зарплата"]
    assert await load_conversation(graph, "never-used") is None


async def test_the_list_has_a_ceiling():
    many = [word(f"слово{i}", f"מילה{i}", f"word{i}") for i in range(MAX_WORDS + 5)]
    graph, context, _ = setup(answer(add=many))
    result = await run_turn(graph, "c1", "everything", context)
    assert len(result.words) == MAX_WORDS


async def test_the_prompt_is_built_from_the_state():
    graph, context, model = setup(answer(add=[OFFICE]), answer())
    await run_turn(graph, "c1", "a new job", context)
    await run_turn(graph, "c1", "harder words", context)
    prompt = model.prompts[1]
    assert "- офис (משרד)" in prompt
    assert "User: a new job" in prompt
    assert prompt.rstrip().endswith('harder words\n"""')


async def test_the_prompt_treats_a_work_as_a_topic_and_never_claims_its_words():
    graph, context, model = setup(answer())
    await run_turn(graph, "c1", "words from a song by Aviv Geffen", context)
    prompt = model.prompts[0]
    # A named song is something to act on, not "a name alone".
    assert "A song, an artist, a book, a film or a show is a topic" in prompt
    # Without its text, a reason may say a word fits the work, never that it is in it.
    assert "Never say that a word appears in a song, book, article or any text you were not given" in prompt


async def test_a_reloaded_conversation_keeps_the_changes_of_each_turn():
    graph, context, _ = setup(answer(add=[OFFICE, BOSS]), answer(known=["офис"]))
    await run_turn(graph, "c1", "a new job", context)
    await run_turn(graph, "c1", "I know офис", context)
    state = await load_conversation(graph, "c1")
    replies = [m.additional_kwargs for m in state["messages"][1::2]]
    assert replies == [
        {"added": ["офис", "начальник"], "removed": []},
        {"added": [], "removed": ["офис"], "known": ["офис"]},
    ]
    assert state["known"] == ["офис"]


async def test_a_word_in_another_alphabet_is_dropped():
    hebrew_in_russian = word("סלוז", "slouse", "slouse")
    english_translation = word("собака", "dog", "dog")  # the translation should be Hebrew
    graph, context, _ = setup(answer(add=[OFFICE, hebrew_in_russian, english_translation, BOSS]))
    result = await run_turn(graph, "c1", "a new job", context)
    assert [w.word for w in result.words] == ["офис", "начальник"]


async def test_a_reply_in_another_alphabet_is_asked_again():
    graph, context, model = setup(answer("Րեյչար գալուստ"), answer("What would you like to learn?"))
    result = await run_turn(graph, "c1", "hello", context)
    assert result.message == "What would you like to learn?"
    assert len(model.prompts) == 2


async def test_each_word_keeps_its_situation_and_the_next_prompt_sees_it():
    graph, context, model = setup(
        answer(add=[OFFICE, word("касса", "קופה", "cash register", group="At the counter")]),
        answer(),
    )
    result = await run_turn(graph, "c1", "a new job", context)
    assert [(w.word, w.group) for w in result.words] == [("офис", "At work"), ("касса", "At the counter")]

    await run_turn(graph, "c1", "more", context)
    # So that more words join the same situations, written the same way.
    assert "- касса (קופה) [group: At the counter]" in model.prompts[1]


async def test_a_comparison_is_kept_only_for_words_in_the_list():
    cup = word("чашка", "כוס", "cup")
    mug = word("кружка", "ספל", "mug")
    graph, context, _ = setup(
        answer(
            add=[OFFICE, cup, mug],
            compare=[ModelComparison(words=["кружка", "чашка"], difference="A mug is bigger")],
        ),
        # A word that is not in the list: no card.
        answer(compare=[ModelComparison(words=["чашка", "стакан"], difference="A glass")]),
    )
    first = await run_turn(graph, "c1", "a cafe", context)
    [card] = first.comparisons
    assert [(w.word, w.translation) for w in card.words] == [("чашка", "כוס"), ("кружка", "ספל")]
    assert card.difference == "A mug is bigger"

    second = await run_turn(graph, "c1", "more", context)
    assert second.comparisons == []


async def found_while_writing(graph, context, text: str) -> list[str]:
    """The words a turn reported while the model was still writing its answer."""
    reports = []
    await run_turn(graph, "c1", text, context, on_progress=reports.append)
    return [report.word.word for report in reports if isinstance(report, WordFound)]


async def test_each_word_is_reported_when_the_next_one_starts():
    graph, context, _ = setup(answer(add=[OFFICE, BOSS, SALARY]))
    # The last word could still be half written: it comes with the whole answer, not before.
    assert await found_while_writing(graph, context, "a new job") == ["офис", "начальник"]


async def test_a_word_is_reported_only_when_it_would_join_the_list():
    table = word("стол", "שולחן", "table")
    lamp = word("лампа", "מנורה", "lamp")
    graph, context, _ = setup(
        answer(add=[OFFICE, BOSS]),
        # офис is in the list, встреча is known as of this answer, סלוז is in the wrong alphabet.
        answer(known=["встреча"], add=[OFFICE, MEETING, word("סלוז", "x", "x"), table, lamp]),
    )
    await run_turn(graph, "c1", "a new job", context)
    assert await found_while_writing(graph, context, "more, I know встреча") == ["стол"]


async def test_a_second_attempt_reports_its_own_words():
    graph, context, _ = setup(
        answer("Րեյչար գալուստ", add=[OFFICE, BOSS]), answer("Words for work", add=[OFFICE, SALARY])
    )
    # The first attempt's words were already sent; the snapshot at the end corrects the list.
    assert await found_while_writing(graph, context, "a new job") == ["офис", "офис"]


async def test_a_reply_may_quote_words_of_the_track():
    graph, context, model = setup(answer("Added офис and בוס for Office", add=[OFFICE]))
    result = await run_turn(graph, "c1", "a new job", context)
    assert result.message == "Added офис and בוס for Office"
    assert len(model.prompts) == 1


async def test_a_reply_in_another_alphabet_twice_is_unavailable():
    # The second message is fine, but a reason in Thai is not.
    graph, context, _ = setup(
        answer("Րեյչար"), answer("ok", add=[OFFICE.model_copy(update={"reason": "ทดสอบ"})])
    )
    with pytest.raises(ModelUnavailable) as raised:
        await run_turn(graph, "c1", "hello", context)
    # The model answered, but not in a way we can use: asking again helps, waiting does not.
    assert raised.value.problem == "unusable_answer"


async def test_the_title_is_asked_for_only_while_there_is_none():
    graph, context, model = setup(answer(title="A new job"), needs_title=True)
    result = await run_turn(graph, "c1", "a new job", context)
    assert result.title == "A new job"
    assert "a short title for the whole conversation" in model.prompts[0]

    graph, context, model = setup(answer(title="Ignored"), needs_title=False)
    result = await run_turn(graph, "c1", "a new job", context)
    assert result.title is None  # not asked for: whatever the model says is not a title
    assert "title: always null" in model.prompts[0]


@pytest.mark.parametrize(
    ("given", "kept"),
    [
        ('  "Moving   to Berlin."  ', "Moving to Berlin"),
        ("", None),
        ("Ր Եր", None),  # another alphabet: dropped, the next turn names it instead
        ("Переезд в Берлин", "Переезд в Берлин"),  # the target's alphabet is allowed, like in a message
        ("word " * 30, ("word " * 16).strip()),  # capped at a word boundary
    ],
)
async def test_the_title_is_tidied_and_checked(given, kept):
    graph, context, _ = setup(answer(title=given), needs_title=True)
    result = await run_turn(graph, "c1", "a new job", context)
    assert result.title == kept


def words_of(result) -> list[str]:
    return [w.word for w in result.words]


async def test_a_remembered_word_never_joins_the_list_not_even_as_a_preview():
    graph, context, model = setup(answer(add=[OFFICE, SALARY, BOSS]))
    seen: list = []
    result = await run_turn(
        graph, "c1", "a new job", replace(context, remembered_words=("Офис",)), on_progress=seen.append
    )
    assert words_of(result) == ["зарплата", "начальник"]
    assert "офис" not in [s.word.word for s in seen if isinstance(s, WordFound)]
    assert "Words they already know (never add these): Офис" in model.prompts[0]


async def test_a_remembered_word_is_not_saved_with_the_conversation():
    # Otherwise it would stay out of this conversation after the user deleted it from memory.
    graph, context, _ = setup(answer(), answer(add=[OFFICE]))
    await run_turn(graph, "c1", "hello", replace(context, remembered_words=("офис",)))
    assert (await load_conversation(graph, "c1"))["known"] == []
    assert words_of(await run_turn(graph, "c1", "a new job", context)) == ["офис"]


async def test_a_reply_says_which_words_it_did_not_add_because_they_are_known():
    graph, context, _ = setup(
        answer("Added офис", add=[OFFICE, BOSS]),
        answer(known=["зарплата"], add=[SALARY]),  # said in this very message: nothing to explain
        answer(add=[OFFICE, BOSS]),  # начальник is in the list already
    )
    context = replace(context, remembered_words=("офис",))
    result = await run_turn(graph, "c1", "where do people work?", context)
    assert (result.added, result.already_known) == (["начальник"], ["офис"])
    assert (await run_turn(graph, "c1", "I know зарплата", context)).already_known == []
    assert (await run_turn(graph, "c1", "more", context)).already_known == ["офис"]


async def test_an_old_list_keeps_a_word_that_was_remembered_since():
    graph, context, _ = setup(answer(add=[OFFICE]), answer(add=[SALARY]))
    await run_turn(graph, "c1", "a new job", context)
    result = await run_turn(graph, "c1", "more", replace(context, remembered_words=("офис",)))
    assert words_of(result) == ["офис", "зарплата"]


async def test_a_known_word_comes_back_when_the_user_asks_for_it():
    graph, context, _ = setup(
        answer(add=[OFFICE, BOSS]), answer(known=["офис"]), answer(not_known=["офис"], add=[OFFICE])
    )
    await run_turn(graph, "c1", "a new job", context)
    await run_turn(graph, "c1", "I know офис", context)
    seen: list = []
    result = await run_turn(graph, "c1", "add офис after all", context, on_progress=seen.append)
    assert words_of(result) == ["начальник", "офис"]
    assert result.not_known == ["офис"]
    assert (await load_conversation(graph, "c1"))["known"] == []


async def test_a_word_remembered_elsewhere_comes_back_too():
    graph, context, _ = setup(answer(not_known=["офис"], add=[OFFICE]))
    result = await run_turn(graph, "c1", "I forgot офис", replace(context, remembered_words=("офис",)))
    assert (words_of(result), result.not_known) == (["офис"], ["офис"])


async def test_a_known_word_named_in_the_message_comes_back_when_only_added():
    graph, context, _ = setup(answer(add=[OFFICE]), answer(add=[OFFICE]))
    remembering = replace(context, remembered_words=("офис",))
    assert words_of(await run_turn(graph, "c1", "words for a new job", remembering)) == []
    result = await run_turn(graph, "c1", "I forgot Офис", remembering)
    assert (words_of(result), result.not_known) == (["офис"], ["офис"])


async def test_a_known_word_asked_back_in_another_language_comes_back():
    graph, context, _ = setup(answer(not_known=["משרד"], add=[OFFICE]))
    result = await run_turn(graph, "c1", "שכחתי משרד", replace(context, remembered_words=("офис",)))
    assert (words_of(result), result.not_known) == (["офис"], ["офис"])


async def test_a_known_word_that_is_both_known_and_added_was_asked_back():
    graph, context, _ = setup(answer(known=[("office", "офис")], add=[OFFICE]))
    result = await run_turn(graph, "c1", "add office after all", replace(context, remembered_words=("офис",)))
    assert (words_of(result), result.known, result.not_known) == (["офис"], [], ["офис"])


async def test_a_known_word_named_in_another_language_comes_back_when_it_is_all_that_is_added():
    graph, context, _ = setup(answer(add=[OFFICE, BOSS]), answer(add=[OFFICE]))
    remembering = replace(context, remembered_words=("офис",))
    more = await run_turn(graph, "c1", "more words about the office", remembering)
    assert (words_of(more), more.already_known) == (["начальник"], ["офис"])
    result = await run_turn(graph, "c1", "שכחתי איך אומרים משרד", remembering)
    assert (words_of(result), result.not_known) == (["начальник", "офис"], ["офис"])


async def test_only_a_known_word_can_be_taken_back_and_i_know_wins():
    graph, context, _ = setup(answer(known=["офис"], not_known=["офис", "зарплата"], add=[OFFICE, SALARY]))
    result = await run_turn(graph, "c1", "I know офис", context)
    assert words_of(result) == ["зарплата"]
    assert (result.known, result.not_known) == (["офис"], [])


async def test_what_the_message_did_not_say_is_not_for_memory():
    graph, context, _ = setup(
        answer(known=["офис", "office", " "]),  # a word in another alphabet, and nothing at all
        answer(known=["офис"]),  # the model repeats what an older message said
        answer(known=["офис"]),
    )
    assert (await run_turn(graph, "c1", "I know офис", context)).known == ["офис"]
    assert (await run_turn(graph, "c1", "more", context)).known == []
    assert (await run_turn(graph, "c1", "I said, I know ОФИС", context)).known == ["офис"]


@pytest.mark.parametrize(
    "said",
    [
        ("בוס", "בוס"),  # the user's own word given back: the list's translation tells
        ("בוס", "босс"),  # not the word that the list has
        ("בוס", "начальник"),
        ("boss", "Начальник"),
        ("boss", "начальник (בוס)"),  # copied with its translation
    ],
)
async def test_a_known_word_said_in_another_language_leaves_the_list(said):
    graph, context, _ = setup(answer(add=[OFFICE, BOSS]), answer(known=[said]))
    await run_turn(graph, "c1", "a new job", context)
    result = await run_turn(graph, "c1", f"I know {said[0]}", context)
    assert (words_of(result), result.removed) == (["офис"], ["начальник"])
    assert result.known == ["начальник"]
    assert (await load_conversation(graph, "c1"))["known"] == ["начальник"]


async def test_a_known_word_that_is_not_in_the_list_is_found_in_the_catalog():
    # The list may be translated to one language while the user writes in another, here the site's.
    graph, context, _ = setup(
        answer(known=[("משרד", "משרד"), ("salary", "salary"), ("כלום", "כלום")], add=[OFFICE, BOSS])
    )
    result = await run_turn(graph, "c1", "I know משרד, salary, כלום", context)
    assert result.known == ["офис", "зарплата"]  # the last is no word of the target language: dropped
    assert words_of(result) == ["начальник"]


async def test_a_word_named_again_in_another_language_is_remembered_again():
    graph, context, _ = setup(*(answer(known=[("משרד", "офис")]) for _ in range(3)))
    assert (await run_turn(graph, "c1", "I know משרד", context)).known == ["офис"]
    assert (await run_turn(graph, "c1", "more", context)).known == []  # only repeated by the model
    assert (await run_turn(graph, "c1", "I know משרד", context)).known == ["офис"]


async def test_a_word_known_in_another_language_is_never_shown_while_it_is_written():
    graph, context, _ = setup(answer(known=[("משרד", "משרד")], add=[OFFICE, SALARY, BOSS]))
    seen: list = []
    await run_turn(graph, "c1", "I know משרד", context, on_progress=seen.append)
    assert "офис" not in [e.word.word for e in seen if isinstance(e, WordFound)]


async def test_the_prompt_names_only_the_newest_of_many_known_words():
    graph, context, model = setup(answer())
    many = tuple(f"слово{number}" for number in range(KNOWN_IN_PROMPT + 5))
    await run_turn(graph, "c1", "hello", replace(context, remembered_words=many))
    assert many[KNOWN_IN_PROMPT - 1] in model.prompts[0]
    assert many[KNOWN_IN_PROMPT] not in model.prompts[0]
