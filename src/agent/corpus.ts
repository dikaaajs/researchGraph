import type { SourceRecord } from './types';

export interface CorpusDocument {
  id: string;
  title: string;
  url: string;
  keywords: string;
  content: string;
}

export const LOCAL_CORPUS: CorpusDocument[] = [
  {
    id: 'doc-lg-01',
    title: 'LangGraph State Management & Checkpointing Guide',
    url: 'https://langchain-ai.github.io/langgraph/concepts/persistence/',
    keywords: 'langgraph state persistence checkpointer memorysaver sqlitesaver thread_id reducer',
    content:
      'LangGraph persists graph state across multi-turn interactions using a Checkpointer (such as MemorySaver for development or SqliteSaver/PostgresSaver for production). Each invocation specifies a thread_id in RunnableConfig. Reducers like add_messages or custom list-merging functions ensure state fields accumulate cleanly across super-steps without overwriting prior turn history.',
  },
  {
    id: 'doc-lg-02',
    title: 'Conditional Routing & Cyclic Agent Workflows in LangGraph',
    url: 'https://langchain-ai.github.io/langgraph/concepts/low_level/#conditional-edges',
    keywords: 'conditional edges cycle loop planner researcher responder routing graph',
    content:
      'Unlike linear DAG pipelines, LangGraph supports cyclic state machines via conditional edges. A router function inspects the current ResearchState (e.g., completed_steps, last_error, or needs_more_research) and returns the next node key. Bounding cycles with max_steps prevents infinite loops when external tools return sparse results.',
  },
  {
    id: 'doc-lg-03',
    title: 'Resilient Tool Calling & Error Recovery Patterns for AI Agents',
    url: 'https://langchain-ai.github.io/langgraph/how-tos/tool-calling-errors/',
    keywords: 'error handling retry fallback timeout tool calling recovery graceful degradation',
    content:
      'Production agents must isolate tool exceptions from the LLM control loop. Catching transient network errors into a dedicated state field (last_error) enables conditional routing to an error_recovery node. That node can apply bounded retries, switch to a cached local document store, or synthesize a transparent partial answer.',
  },
  {
    id: 'doc-lg-04',
    title: 'Grounded Synthesis and Citation Verification in Research Agents',
    url: 'https://arxiv.org/abs/2310.11511',
    keywords: 'citation grounding retrieval augmented generation rag verification sources',
    content:
      'Grounded research assistants attach immutable SourceRecord metadata at tool execution time rather than asking the LLM to recall URLs from parametric memory. Numbered inline citations mapped directly to tool-verified URLs sharply reduce hallucinated references.',
  },
  {
    id: 'doc-lg-05',
    title: 'Multi-Agent vs Single-Graph Orchestration Trade-offs',
    url: 'https://blog.langchain.dev/langgraph-multi-agent-workflows/',
    keywords: 'multi-agent supervisor planner researcher trade-offs latency token cost',
    content:
      'Decomposing a research workflow into Planner, Researcher, and Responder nodes inside a single shared StateGraph offers explicit control over token budgets and deterministic routing, while avoiding the inter-agent serialization overhead of fully autonomous agent swarms.',
  },
];

export const SIMULATED_WEB_INDEX: CorpusDocument[] = [
  {
    id: 'web-01',
    title: 'Building Reliable Stateful Agents with LangGraph Checkpointers (2025)',
    url: 'https://engineering.example.org/langgraph-stateful-agents-2025',
    keywords: 'langgraph stateful checkpointer multi-turn memory production sqlite postgres',
    content:
      'Field benchmarks show that separating planning state from raw tool output logs cuts prompt token usage by 38% across 5-turn research sessions while preserving full auditability.',
  },
  {
    id: 'web-02',
    title: 'Comparing Agentic Search Architectures: Planner-Worker vs ReAct',
    url: 'https://research.example.org/planner-worker-vs-react',
    keywords: 'planner worker react research agent multi-step evaluation accuracy',
    content:
      'Explicit Planner-Researcher-Responder architectures outperform single-loop ReAct agents on multi-hop synthesis queries because sub-questions are decomposed upfront before tool execution.',
  },
  {
    id: 'web-03',
    title: 'Handling External API Timeouts in LLM Tool Pipelines',
    url: 'https://systems.example.org/llm-tool-timeout-patterns',
    keywords: 'timeout retry circuit breaker fallback tool error recovery agent',
    content:
      'Using a dedicated recovery node with a retry cap of 1-2 attempts and automatic fallback to local indexed knowledge guarantees p99 response completion even during upstream search outages.',
  },
];

export class ToolTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolTimeoutError';
  }
}

export function scoreRelevance(query: string, doc: CorpusDocument): number {
  const tokens = new Set(
    query
      .split(/\s+/)
      .map((tok) => tok.replace(/[.,?!:;()[\]]/g, '').toLowerCase())
      .filter((tok) => tok.length > 2)
  );
  const haystack = `${doc.title} ${doc.keywords} ${doc.content}`.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) {
      score += 1;
    }
  }
  return score;
}

export function executeDocumentRetrieval(
  query: string,
  maxResults = 2
): { findings: string[]; sources: SourceRecord[] } {
  const ranked = [...LOCAL_CORPUS].sort(
    (a, b) => scoreRelevance(query, b) - scoreRelevance(query, a)
  );
  const topDocs = ranked.slice(0, Math.max(1, Math.min(maxResults, LOCAL_CORPUS.length)));
  const now = new Date().toISOString();

  return {
    findings: topDocs.map((doc) => `[${doc.title}] ${doc.content}`),
    sources: topDocs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      url: doc.url,
      tool: 'document_retrieval',
      snippet: `${doc.content.slice(0, 175)}...`,
      retrievedAt: now,
    })),
  };
}

export function executeWebSearch(
  query: string,
  simulateTimeout = false
): { findings: string[]; sources: SourceRecord[]; latencyMs: number } {
  if (simulateTimeout || query.toLowerCase().includes('simulate_error')) {
    throw new ToolTimeoutError(
      `Upstream web_search timed out after 2500ms for query "${query}".`
    );
  }

  const ranked = [...SIMULATED_WEB_INDEX].sort(
    (a, b) => scoreRelevance(query, b) - scoreRelevance(query, a)
  );
  const topHits = ranked.slice(0, 2);
  const now = new Date().toISOString();

  return {
    latencyMs: 24,
    findings: topHits.map((hit) => `[${hit.title}] ${hit.content}`),
    sources: topHits.map((hit) => ({
      id: hit.id,
      title: hit.title,
      url: hit.url,
      tool: 'web_search',
      snippet: `${hit.content.slice(0, 175)}...`,
      retrievedAt: now,
    })),
  };
}
