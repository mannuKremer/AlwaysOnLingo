"""A toy LangGraph: no model, no database. Only the four ideas: state, node, edges, checkpointer."""

import operator
from typing import Annotated, TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph


# 1. STATE: what the conversation holds. A TypedDict is a plain dict with known keys.
class ChatState(TypedDict):
    # Annotated[..., operator.add] is a "reducer": a node's update is ADDED to the old list
    # (old + new), instead of replacing it. That is how messages pile up turn after turn.
    messages: Annotated[list[str], operator.add]
    # No reducer: a node's update REPLACES the old value.
    words: list[str]
    known: Annotated[list[str], operator.add]


# 2. NODE: a plain function. It reads the whole state and returns ONLY what it changes.
def respond(state: ChatState) -> dict:
    last = state["messages"][-1].removeprefix("user: ")
    if last.startswith("I know "):
        word = last.removeprefix("I know ")
        return {
            "words": [w for w in state["words"] if w != word],
            "known": [word],
            "messages": [f"bot: removed {word}"],
        }
    # A pretend model: "cafe" gives cafe words.
    return {"words": ["caffè", "cornetto", "conto"], "messages": ["bot: here are 3 words"]}


# 3. EDGES: the order of the nodes. Here the simplest graph: START -> respond -> END.
builder = StateGraph(ChatState)
builder.add_node("respond", respond)
builder.add_edge(START, "respond")
builder.add_edge("respond", END)

# 4. CHECKPOINTER: saves the state after every step, under a thread_id.
# InMemorySaver keeps it in a dict in memory; the real one (PostgresSaver) keeps it in Postgres.
graph = builder.compile(checkpointer=InMemorySaver())


def turn(thread_id: str, text: str) -> None:
    config = {"configurable": {"thread_id": thread_id}}
    # We send ONLY the new message. The checkpointer loads the rest of the state by itself.
    state = graph.invoke({"messages": [f"user: {text}"]}, config)
    print(f"[{thread_id}] {text!r:22} -> words={state['words']} known={state['known']}")


turn("conversation-A", "words for a cafe")
turn("conversation-A", "I know caffè")
turn("conversation-B", "words for a cafe")  # another thread: starts empty, knows nothing of A

print("\nEverything conversation-A remembers:")
for message in graph.get_state({"configurable": {"thread_id": "conversation-A"}}).values["messages"]:
    print("  ", message)
