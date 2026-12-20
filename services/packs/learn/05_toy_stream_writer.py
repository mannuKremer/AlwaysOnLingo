"""A toy LangGraph graph that reports its progress while it runs, with the runtime's stream writer.

No model and no network: the nodes sleep to stand in for slow work.

Run from services/packs:  uv run python learn/05_toy_stream_writer.py
"""

import asyncio
import time
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime


class State(TypedDict):
    request: str
    words: list[str]


# 1. A NODE WRITES PROGRESS: runtime.stream_writer sends anything to whoever streams the graph, at once.
#    It does not touch the state; it is a side channel, only for the stream.
async def research(state: State, runtime: Runtime) -> dict:
    runtime.stream_writer({"step": "research", "status": "started"})
    await asyncio.sleep(1.0)
    runtime.stream_writer({"step": "research", "status": "finished"})
    return {}


async def choose(state: State, runtime: Runtime) -> dict:
    runtime.stream_writer({"step": "choose", "status": "started"})
    await asyncio.sleep(1.0)
    words = ["order", "tip", "menu"]
    for word in words:
        await asyncio.sleep(0.3)
        runtime.stream_writer({"step": "choose", "word": word})  # one message per word, as it is ready
    return {"words": words}


builder = StateGraph(State)
builder.add_node("research", research)
builder.add_node("choose", choose)
builder.add_edge(START, "research")
builder.add_edge("research", "choose")
builder.add_edge("choose", END)
graph = builder.compile()


async def main() -> None:
    began = time.monotonic()
    # 2. THE CALLER STREAMS: "custom" gives what the nodes wrote, "values" the whole state after each
    #    step. With a list of modes, every item is a (mode, chunk) pair.
    async for mode, chunk in graph.astream(
        {"request": "a cafe job", "words": []}, stream_mode=["custom", "values"]
    ):
        print(f"{time.monotonic() - began:4.1f}s  {mode:<6}  {chunk}")


if __name__ == "__main__":
    asyncio.run(main())
