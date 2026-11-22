"""A toy agent: the real model, one fake tool, and the loop model -> tools -> model.

Run from services/packs:  uv run python learn/02_toy_agent.py
It needs OPENROUTER_API_KEY in .env (the same key the service uses).
"""

import asyncio

from langchain_core.messages import HumanMessage
from langchain_core.tools import tool
from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition

from packs.config import get_settings
from packs.llm import openrouter_chat

# A pretend song library: one song made up for this toy, so no real lyrics live in the repo.
SONGS = {
    "שיר הגשם": "גשם על החלון, הלב שקט. רחוב ריק, פנס צהוב, ואני מחכה לבוקר.",
}


# 1. TOOL: a plain function. @tool reads its name, its type hints and its docstring, and builds the
#    description the model sees. The docstring IS part of the prompt: it is how the model decides.
@tool
def search_songs(query: str) -> str:
    """Search a song library by title. Returns the song's lyrics, or 'not found'."""
    print(f"   [tool runs] search_songs({query!r})")
    for title, lyrics in SONGS.items():
        if title in query or query in title:
            return lyrics
    return "not found"


TOOLS = [search_songs]

# 2. BIND: every call to the model now carries the tools' descriptions. The model may answer with
#    text, or with tool_calls ("please run search_songs with this query"). It never runs anything.
model = openrouter_chat(get_settings(), temperature=0).bind_tools(TOOLS)


# 3. NODES: the model node asks the model; ToolNode runs whatever tool_calls the last message holds
#    and adds each result as a ToolMessage. MessagesState = {"messages": [...]} with add_messages.
async def call_model(state: MessagesState) -> dict:
    return {"messages": [await model.ainvoke(state["messages"])]}


graph = StateGraph(MessagesState)
graph.add_node("model", call_model)
graph.add_node("tools", ToolNode(TOOLS))

# 4. EDGES: tools_condition looks at the model's last message: tool_calls -> "tools", none -> END.
#    The edge back from tools to model is what makes it a loop.
graph.add_edge(START, "model")
graph.add_conditional_edges("model", tools_condition)
graph.add_edge("tools", "model")
agent = graph.compile()


async def ask(question: str) -> None:
    print(f"\nYOU: {question}")
    # stream_mode="updates": after every node, yield what that node added to the state.
    async for step in agent.astream({"messages": [HumanMessage(question)]}, stream_mode="updates"):
        for node, update in step.items():
            message = update["messages"][-1]
            if getattr(message, "tool_calls", None):
                calls = ", ".join(f"{c['name']}({c['args']})" for c in message.tool_calls)
                print(f"-> {node}: asks for a tool: {calls}")
            else:
                print(f"-> {node}: {message.content}")


async def main() -> None:
    await ask("Give me the important words from the song 'שיר הגשם'")
    await ask("How are you?")  # nothing to look up: one step, no tool


asyncio.run(main())
