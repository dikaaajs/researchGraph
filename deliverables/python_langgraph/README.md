# LangGraph Research Assistant Agent

A stateful, multi-step Research Assistant Agent built with **LangGraph** (`StateGraph` + `MemorySaver`), featuring structured planning, dual-tool research execution, conditional routing, multi-turn conversation persistence, source citation tracking, and graceful error recovery.

## Features

- **4-Node StateGraph Architecture**: `planner` -> `researcher` <-> `error_recovery` -> `responder`
- **Dual Tools**:
  - `document_retrieval`: Searches an indexed local technical knowledge base.
  - `web_search`: Queries external web articles (with controlled timeout simulation).
- **Multi-Turn State Persistence**: Powered by LangGraph `MemorySaver` keyed on `thread_id`, preserving `messages`, accumulated `evidence`, and deduplicated `sources` across turns.
- **Graceful Error Recovery**: Transient `ToolTimeoutError` exceptions are captured into `last_error`, routed via conditional edge to `error_recovery`, and resolved via local fallback without crashing the run.

## Setup Instructions

1. **Create & activate a virtual environment** (Python 3.10+):
   ```bash
   python -m venv .venv
   source .venv/bin/activate   # On Windows: .venv\Scripts\activate
   ```

2. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Optional LLM API Key** (runs in deterministic offline synthesis mode if omitted):
   ```bash
   export GEMINI_API_KEY="your-key-here"
   # or: export OPENAI_API_KEY="your-key-here"
   ```

4. **Run the 3-Turn Verification Demo**:
   ```bash
   python main.py --demo
   ```

5. **Run Interactive Mode**:
   ```bash
   python main.py
   ```
   Prefix any query with `!error ` in interactive mode to test simulated tool timeout recovery.

6. **Run Automated Tests**:
   ```bash
   pytest -v
   ```
