"""
Unit and integration tests for the LangGraph Research Assistant Agent.
Run with: pytest -v
"""

import uuid
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import MemorySaver

from graph import build_research_graph
from state import merge_sources


def test_merge_sources_deduplicates_by_url():
    s1 = [{"id": "1", "title": "Doc A", "url": "https://a.test", "tool": "web_search", "snippet": "...", "retrieved_at": "t1"}]
    s2 = [
        {"id": "1b", "title": "Doc A Dup", "url": "https://a.test", "tool": "document_retrieval", "snippet": "...", "retrieved_at": "t2"},
        {"id": "2", "title": "Doc B", "url": "https://b.test", "tool": "web_search", "snippet": "...", "retrieved_at": "t2"},
    ]
    merged = merge_sources(s1, s2)
    assert len(merged) == 2
    assert [m["url"] for m in merged] == ["https://a.test", "https://b.test"]


def test_multi_turn_state_persistence_and_tool_calls():
    graph = build_research_graph(MemorySaver())
    config = {"configurable": {"thread_id": f"test-{uuid.uuid4().hex[:6]}"}}

    turn1 = graph.invoke(
        {
            "messages": [HumanMessage(content="Explain LangGraph state persistence")],
            "topic": "LangGraph state persistence",
            "max_steps": 2,
            "simulate_tool_error": False,
        },
        config=config,
    )
    assert len(turn1["sources"]) >= 2
    assert any(log["tool_name"] == "document_retrieval" for log in turn1["tool_logs"])
    assert any(log["tool_name"] == "web_search" for log in turn1["tool_logs"])

    turn2 = graph.invoke(
        {
            "messages": [HumanMessage(content="List the sources we found so far")],
            "topic": "List the sources",
            "max_steps": 2,
            "simulate_tool_error": False,
        },
        config=config,
    )
    assert len(turn2["messages"]) >= 4  # 2 Human + 2 AI persisted in thread
    assert len(turn2["sources"]) >= len(turn1["sources"])


def test_graceful_tool_error_recovery():
    graph = build_research_graph(MemorySaver())
    config = {"configurable": {"thread_id": f"err-{uuid.uuid4().hex[:6]}"}}

    result = graph.invoke(
        {
            "messages": [HumanMessage(content="How should agents handle API timeouts?")],
            "topic": "API timeouts",
            "max_steps": 2,
            "simulate_tool_error": True,
        },
        config=config,
    )
    assert result["last_error"] is None
    assert any(log["status"] == "error" for log in result["tool_logs"])
    assert any(log["status"] == "recovered" for log in result["tool_logs"])
    assert "Sources" in result["final_answer"]
