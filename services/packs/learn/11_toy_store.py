"""A toy long term memory: no model, no database. One idea: the checkpointer remembers a CONVERSATION,
the store remembers a USER. The same graph as 01_toy_graph.py, with a store beside the checkpointer."""

import operator
from dataclasses import dataclass
from typing import Annotated, TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.store.memory import InMemoryStore

CAFE_WORDS = ["кофе", "чашка", "счёт"]


class ChatState(TypedDict):
    messages: Annotated[list[str], operator.add]
    words: list[str]


# Who is talking, and what they learn. Given to every run, never saved.
@dataclass(frozen=True)
class ChatContext:
    user_id: str
    target: str


def respond(state: ChatState, runtime: Runtime[ChatContext]) -> dict:
    # The NAMESPACE is the "folder" the memories are in. No thread_id in it: that is the whole trick.
    folder = (runtime.context.user_id, "known_words", runtime.context.target)

    message = state["messages"][-1]
    if message.startswith("I know "):
        word = message.removeprefix("I know ")
        runtime.store.put(folder, word, {"word": word})  # folder, key, value
        return {"words": [w for w in state["words"] if w != word]}

    known = {item.key for item in runtime.store.search(folder)}
    return {"words": [w for w in CAFE_WORDS if w not in known]}


builder = StateGraph(ChatState, context_schema=ChatContext)
builder.add_node("respond", respond)
builder.add_edge(START, "respond")
builder.add_edge("respond", END)
graph = builder.compile(checkpointer=InMemorySaver(), store=InMemoryStore())


def turn(user_id: str, thread_id: str, text: str) -> None:
    config = {"configurable": {"thread_id": thread_id}}
    context = ChatContext(user_id=user_id, target="ru")
    state = graph.invoke({"messages": [text]}, config, context=context)
    print(f"{user_id:5} {thread_id:8} {text!r:18} -> {state['words']}")


turn("mannu", "monday", "words for a cafe")
turn("mannu", "monday", "I know кофе")
turn("mannu", "friday", "words for a cafe")  # a new conversation, the same user: кофе stays out
turn("dana", "friday-2", "words for a cafe")  # another user: another folder, so кофе is there
