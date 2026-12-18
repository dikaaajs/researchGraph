# Architecture & Design Write-Up: LangGraph Research Assistant Agent

## 1. Architecture Diagram

```
                         +---------+
                         |  START  |
                         +----+----+
                              |
                              v
                   +----------+----------+
                   |    planner_node     |
                   |  Decomposes topic   |
                   |  into sub-queries   |
                   +----------+----------+
                              |
              [route_after_planner: conditional]
                 /                         \
      (needs_research)              (meta follow-up)
               /                             \
              v                               \
   +----------+-----------+                    \
   |   researcher_node    |<----+               \
   | Calls:               |     |                |
   | - document_retrieval |     | (retry <= 1)   |
   | - web_search         |     |                |
   +----------+-----------+     |                |
              |                 |                |
   [route_after_researcher]     |                |
     /        |          \      |                |
(error)   (more steps)  (done)  |                |
   /          |            \    |                |
  v           |             v   |                |
+-------------+--+        +-----+----------------+--+
| error_recovery |------->|     responder_node      |
| Logs fault,    |        | Synthesizes cited brief |
| local fallback |        | & appends AIMessage     |
+----------------+        +------------+------------+
                                       |
                                       v
                                  +----+----+
                                  |   END   |
                                  +---------+
```

## 2. Design Decisions & Trade-Offs

### Typed State with Custom Deduplicating Reducers (`ResearchState`)
Rather than storing raw tool JSON inside `messages` (which inflates LLM context windows on every subsequent turn), `ResearchState` separates conversational turns (`messages` via `add_messages`) from structured research artifacts (`evidence`, `sources`, and `tool_logs`). The `merge_sources` reducer deduplicates citations by URL across turns so follow-up questions preserve a clean bibliography without ballooning token counts.
- **Trade-off**: Slightly more boilerplate in `state.py` compared to a single `MessagesState`, in exchange for deterministic citation tracking and predictable prompt sizes.

### Explicit 4-Node Graph vs. Single ReAct Loop
A single-node ReAct loop lets the model decide when to stop, which can lead to premature answers or runaway tool cycles on ambiguous topics. Separating `planner`, `researcher`, `error_recovery`, and `responder` makes control flow inspectable and bounds execution with `max_steps`.
- **Trade-off**: Less spontaneous improvisation than an unconstrained ReAct agent, but far higher reliability, observability, and cost control.

### Thread-Keyed Checkpointing (`MemorySaver`)
Using LangGraph's checkpointer interface keyed by `configurable.thread_id` enables zero-friction multi-turn persistence while keeping the node functions pure and stateless.
- **Trade-off**: `MemorySaver` stores checkpoints in RAM and resets on process exit; swapping it for `SqliteSaver` or `PostgresSaver` is a 2-line change for production durability.

## 3. Challenge Faced & How It Was Solved

**Challenge — Preventing Tool Exceptions from Corrupting Graph State Across Turns:**  
When `web_search` raises a `ToolTimeoutError` mid-loop, letting the exception propagate aborts the entire `graph.invoke()` call before the checkpoint is committed, losing the partial evidence already gathered by `document_retrieval`. Conversely, silently swallowing the error inside the tool causes the `responder` to hallucinate missing facts.

**Solution:**  
`researcher_node` catches `ToolTimeoutError` explicitly, preserves any `evidence` and `sources` already retrieved in that step, writes a structured diagnostic to `last_error` and `tool_logs`, and yields control to `route_after_researcher`. The conditional edge routes directly to `error_recovery_node`, which logs a `"recovered"` audit event, executes a local corpus fallback, clears `last_error`, and routes cleanly to `responder_node`—guaranteeing a grounded response and a clean checkpointed thread state.

## 4. What I Would Improve With More Time

1. **Persistent SQLite/Postgres Checkpointing & Branch Replay**: Swap `MemorySaver` for `AsyncPostgresSaver` and add time-travel debugging UI hooks to rewind or fork from any prior `checkpoint_id`.
2. **Semantic Reranking & Hybrid Search**: Replace keyword overlap scoring in `document_retrieval` with hybrid BM25 + dense vector embeddings (`gemini-embedding-2`) and cross-encoder reranking.
3. **Parallel Sub-Query Execution (`Send` API)**: Use LangGraph's `Send` map-reduce pattern so independent sub-queries from `planner_node` execute concurrently rather than sequentially.
4. **Automated Citation Grounding Verification**: Add a post-synthesis verifier edge that checks every `[n]` claim against its `SourceRecord.snippet` before emitting `final_answer`.
