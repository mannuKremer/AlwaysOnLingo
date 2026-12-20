"""A toy AG-UI server: one endpoint that streams a made-up chat turn as AG-UI events.

No model, no database, no sign in: every event is written by hand, so the protocol is all there is
to look at. The pauses between events stand in for the model thinking.

Run from services/packs:   uv run python learn/04_toy_ag_ui.py
Watch the stream:          curl -N -X POST localhost:8002/agent -H 'Content-Type: application/json' \
                             -d '{"threadId":"t1","runId":"r1","state":{},"messages":[],"tools":[],
                                  "context":[],"forwardedProps":{}}'
"""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator

import uvicorn
from ag_ui.core import (
    BaseEvent,
    RunAgentInput,
    RunFinishedEvent,
    RunStartedEvent,
    StateSnapshotEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
    ToolCallArgsEvent,
    ToolCallEndEvent,
    ToolCallStartEvent,
)
from ag_ui.encoder import EventEncoder
from fastapi import FastAPI
from fastapi.responses import StreamingResponse

app = FastAPI()


async def chat_turn(run: RunAgentInput) -> AsyncIterator[BaseEvent]:
    """One chat turn as a sequence of events. An async generator: each `yield` is sent right away."""
    # 1. LIFECYCLE: a run opens with RUN_STARTED and closes with RUN_FINISHED (or RUN_ERROR).
    yield RunStartedEvent(thread_id=run.thread_id, run_id=run.run_id)
    await asyncio.sleep(0.8)

    # 2. TEXT: one message in pieces. START and END frame it; each CONTENT carries a delta.
    message_id = str(uuid.uuid4())
    yield TextMessageStartEvent(message_id=message_id, role="assistant")
    for delta in ["Words ", "for your ", "café job:"]:
        await asyncio.sleep(0.4)
        yield TextMessageContentEvent(message_id=message_id, delta=delta)
    yield TextMessageEndEvent(message_id=message_id)
    await asyncio.sleep(0.6)

    # 3. STATE: the whole list of words. The client replaces its copy with this snapshot.
    yield StateSnapshotEvent(snapshot={"words": ["café", "order", "tip", "menu", "barista"]})
    await asyncio.sleep(0.6)

    # 4. GENERATIVE UI: a "tool call" whose name is a component and whose arguments are its props.
    #    The arguments arrive as JSON text in pieces, like the text deltas above.
    tool_call_id = str(uuid.uuid4())
    yield ToolCallStartEvent(tool_call_id=tool_call_id, tool_call_name="show_word_card")
    props = json.dumps({"concept_id": "order"})
    for start in range(0, len(props), 12):
        await asyncio.sleep(0.2)
        yield ToolCallArgsEvent(tool_call_id=tool_call_id, delta=props[start : start + 12])
    yield ToolCallEndEvent(tool_call_id=tool_call_id)

    yield RunFinishedEvent(thread_id=run.thread_id, run_id=run.run_id)


@app.post("/agent")
async def agent(run: RunAgentInput) -> StreamingResponse:
    encoder = EventEncoder()
    # Turn each event into one SSE frame, "data: {json}\n\n", as it comes out of the generator.
    frames = (encoder.encode(event) async for event in chat_turn(run))
    return StreamingResponse(frames, media_type=encoder.get_content_type())


if __name__ == "__main__":
    uvicorn.run(app, port=8002)
