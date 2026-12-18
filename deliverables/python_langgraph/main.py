"""
Interactive CLI & scripted multi-turn demo for the LangGraph Research Assistant.

Usage:
  python main.py --demo     # Runs a 3-turn demonstration (multi-step, persistence, error recovery)
  python main.py            # Starts an interactive multi-turn research session
"""

from __future__ import annotations

import argparse
import uuid
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import MemorySaver

from graph import build_research_graph


def run_demo() -> None:
    print("=== LangGraph Research Assistant: Multi-Turn & Error Recovery Demo ===\n")
    graph = build_research_graph(MemorySaver())
    thread_id = f"demo-{uuid.uuid4().hex[:8]}"
    config = {"configurable": {"thread_id": thread_id}}

    # Turn 1: Multi-step research query invoking both document_retrieval and web_search
    print("--- Turn 1: Multi-Step Research Query ---")
    turn1 = graph.invoke(
        {
            "messages": [HumanMessage(content="How does LangGraph manage state persistence across multi-turn conversations?")],
            "topic": "LangGraph state persistence",
            "max_steps": 2,
            "simulate_tool_error": False,
        },
        config=config,
    )
    print(f"Thread ID: {thread_id}")
    print(f"Tools executed: {[log['tool_name'] for log in turn1['tool_logs']]}")
    print(f"Accumulated sources: {len(turn1['sources'])}")
    print(turn1["final_answer"])
    print("\n" + "=" * 72 + "\n")

    # Turn 2: Follow-up on the SAME thread_id demonstrating state persistence
    print("--- Turn 2: Follow-up Query (Same Thread State) ---")
    turn2 = graph.invoke(
        {
            "messages": [HumanMessage(content="List the sources we found so far and explain conditional routing.")],
            "topic": "LangGraph conditional routing",
            "max_steps": 2,
            "simulate_tool_error": False,
        },
        config=config,
    )
    print(f"Total messages in persisted thread: {len(turn2['messages'])}")
    print(f"Total deduplicated sources in state: {len(turn2['sources'])}")
    print(turn2["final_answer"])
    print("\n" + "=" * 72 + "\n")

    # Turn 3: Simulated tool timeout demonstrating graceful error recovery
    print("--- Turn 3: Simulated Web Search Timeout & Graceful Recovery ---")
    turn3 = graph.invoke(
        {
            "messages": [HumanMessage(content="What are the best retry patterns for external API timeouts in agents?")],
            "topic": "Agent tool timeout recovery",
            "max_steps": 2,
            "simulate_tool_error": True,
        },
        config=config,
    )
    print("Recent tool execution statuses:", [(l["tool_name"], l["status"]) for l in turn3["tool_logs"][-3:]])
    print(turn3["final_answer"])


def run_interactive() -> None:
    graph = build_research_graph(MemorySaver())
    thread_id = f"session-{uuid.uuid4().hex[:8]}"
    config = {"configurable": {"thread_id": thread_id}}
    print(f"Interactive LangGraph Research Assistant (thread_id={thread_id})")
    print("Type 'exit' to quit, or prefix with '!error ' to simulate a tool timeout.\n")

    while True:
        user_input = input("Research Topic > ").strip()
        if not user_input or user_input.lower() in {"exit", "quit"}:
            break
        simulate_err = user_input.startswith("!error ")
        query = user_input[len("!error "):] if simulate_err else user_input

        result = graph.invoke(
            {
                "messages": [HumanMessage(content=query)],
                "topic": query,
                "max_steps": 2,
                "simulate_tool_error": simulate_err,
            },
            config=config,
        )
        print("\n" + result["final_answer"] + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="LangGraph Research Assistant Agent")
    parser.add_argument("--demo", action="store_true", help="Run automated 3-turn demo")
    args = parser.parse_args()
    if args.demo:
        run_demo()
    else:
        run_interactive()
