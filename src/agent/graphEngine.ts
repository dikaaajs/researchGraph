import { executeDocumentRetrieval, executeWebSearch, ToolTimeoutError } from './corpus';
import type {
  NodeTraceEvent,
  ResearchState,
  SourceRecord,
  ToolExecutionLog,
} from './types';

export function mergeSources(
  existing: SourceRecord[] = [],
  incoming: SourceRecord[] = []
): SourceRecord[] {
  const merged: SourceRecord[] = [...existing];
  const seenUrls = new Set(merged.map((s) => s.url));
  for (const item of incoming) {
    if (!seenUrls.has(item.url)) {
      merged.push(item);
      seenUrls.add(item.url);
    }
  }
  return merged;
}

export function createInitialResearchState(threadId: string): ResearchState {
  return {
    threadId,
    topic: '',
    researchPlan: [],
    completedSteps: 0,
    maxSteps: 2,
    evidence: [],
    sources: [],
    toolLogs: [],
    lastError: null,
    retryCount: 0,
    needsMoreResearch: false,
    simulateToolError: false,
    finalAnswer: '',
  };
}

export function plannerNode(state: ResearchState, userQuery: string): ResearchState {
  const lowerQ = userQuery.toLowerCase();
  const isMetaFollowup =
    state.sources.length > 0 &&
    (lowerQ.includes('list the sources') ||
      lowerQ.includes('recap') ||
      lowerQ.includes('summarize what we found') ||
      lowerQ.includes('which sources'));

  if (isMetaFollowup) {
    return {
      ...state,
      topic: userQuery,
      researchPlan: [],
      completedSteps: 0,
      needsMoreResearch: false,
      lastError: null,
      retryCount: 0,
    };
  }

  return {
    ...state,
    topic: userQuery,
    researchPlan: [
      `${userQuery} architecture and state management`,
      `${userQuery} tool calling and error recovery benchmarks`,
    ],
    completedSteps: 0,
    maxSteps: state.maxSteps || 2,
    needsMoreResearch: true,
    lastError: null,
    retryCount: 0,
  };
}

export function researcherNode(state: ResearchState): ResearchState {
  const stepIdx = state.completedSteps;
  const subQuery = state.researchPlan[stepIdx] ?? state.topic;

  const docRes = executeDocumentRetrieval(subQuery, 2);
  const newLogs: ToolExecutionLog[] = [
    {
      step: stepIdx + 1,
      toolName: 'document_retrieval',
      query: subQuery,
      status: 'success',
      latencyMs: 11,
      detail: `Retrieved ${docRes.sources.length} indexed technical documents.`,
    },
  ];

  let nextEvidence = [...state.evidence, ...docRes.findings];
  let nextSources = mergeSources(state.sources, docRes.sources);

  const shouldFail = state.simulateToolError && state.retryCount === 0;
  try {
    const webRes = executeWebSearch(subQuery, shouldFail);
    nextEvidence = [...nextEvidence, ...webRes.findings];
    nextSources = mergeSources(nextSources, webRes.sources);
    newLogs.push({
      step: stepIdx + 1,
      toolName: 'web_search',
      query: subQuery,
      status: 'success',
      latencyMs: webRes.latencyMs,
      detail: `Fetched ${webRes.sources.length} external search articles.`,
    });
  } catch (err) {
    const msg = err instanceof ToolTimeoutError ? err.message : String(err);
    newLogs.push({
      step: stepIdx + 1,
      toolName: 'web_search',
      query: subQuery,
      status: 'error',
      latencyMs: 2500,
      detail: msg,
    });
    return {
      ...state,
      evidence: nextEvidence,
      sources: nextSources,
      toolLogs: [...state.toolLogs, ...newLogs],
      lastError: msg,
      needsMoreResearch: true,
    };
  }

  const nextCompleted = stepIdx + 1;
  const moreNeeded =
    nextCompleted < Math.min(state.researchPlan.length, state.maxSteps);

  return {
    ...state,
    completedSteps: nextCompleted,
    evidence: nextEvidence,
    sources: nextSources,
    toolLogs: [...state.toolLogs, ...newLogs],
    lastError: null,
    needsMoreResearch: moreNeeded,
  };
}

export function errorRecoveryNode(state: ResearchState): ResearchState {
  const retries = state.retryCount + 1;
  const errMsg = state.lastError ?? 'Unknown tool error';
  const fallbackRes = executeDocumentRetrieval(`${state.topic} fallback recovery`, 2);

  const recoveryLog: ToolExecutionLog = {
    step: state.completedSteps + 1,
    toolName: 'error_recovery',
    query: state.topic,
    status: 'recovered',
    latencyMs: 14,
    detail: `Handled "${errMsg}" (attempt ${retries}). Cleared fault and supplemented from local index.`,
  };

  return {
    ...state,
    retryCount: retries,
    lastError: null,
    simulateToolError: false,
    completedSteps: state.completedSteps + 1,
    evidence: [...state.evidence, ...fallbackRes.findings],
    sources: mergeSources(state.sources, fallbackRes.sources),
    toolLogs: [...state.toolLogs, recoveryLog],
    needsMoreResearch: false,
  };
}

export function routeAfterPlanner(state: ResearchState): 'researcher' | 'responder' {
  if (!state.needsMoreResearch || state.researchPlan.length === 0) {
    return 'responder';
  }
  return 'researcher';
}

export function routeAfterResearcher(
  state: ResearchState
): 'error_recovery' | 'researcher' | 'responder' {
  if (state.lastError) {
    return 'error_recovery';
  }
  if (state.needsMoreResearch && state.completedSteps < state.maxSteps) {
    return 'researcher';
  }
  return 'responder';
}

export function routeAfterRecovery(state: ResearchState): 'researcher' | 'responder' {
  if (state.retryCount <= 1 && state.completedSteps < state.maxSteps) {
    return 'researcher';
  }
  return 'responder';
}

export function responderNode(state: ResearchState): ResearchState {
  const recentFindings = state.evidence.slice(-4);
  const recentLogs = state.toolLogs.slice(-6);
  const hadRecovery = recentLogs.some((l) => l.status === 'recovered');

  const lines =
    recentFindings.length > 0
      ? recentFindings.map((finding, idx) => {
          const citeNum = Math.min(idx + 1, Math.max(1, state.sources.length));
          return `- ${finding} [${citeNum}]`;
        })
      : ['- Reusing persisted conversation memory and verified sources from earlier turns.'];

  const recoveryBanner = hadRecovery
    ? '\n\n**Recovery Note:** A simulated `web_search` timeout was caught cleanly and resolved via the `error_recovery` node using local document fallback without losing prior turn context.'
    : '';

  const sourceList = state.sources
    .map((s, idx) => `[${idx + 1}] ${s.title} (${s.tool}) — ${s.url}`)
    .join('\n');

  const finalAnswer = [
    `### Research Synthesis: ${state.topic}`,
    `Synthesized across **${state.sources.length} deduplicated sources** persisted on thread \`${state.threadId}\`.`,
    '',
    ...lines,
    recoveryBanner,
    '',
    '### Verified Sources',
    sourceList,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    ...state,
    finalAnswer,
  };
}

export function runDeterministicResearchGraph(
  prevState: ResearchState,
  userQuery: string,
  options: { simulateToolError?: boolean; maxSteps?: number } = {}
): { state: ResearchState; trace: NodeTraceEvent[]; newSourcesCount: number } {
  const beforeSourceCount = prevState.sources.length;
  const trace: NodeTraceEvent[] = [];

  let state: ResearchState = {
    ...prevState,
    maxSteps: options.maxSteps ?? prevState.maxSteps ?? 2,
    simulateToolError: Boolean(options.simulateToolError),
  };

  trace.push({
    node: 'START',
    nextEdge: 'START -> planner',
    summary: `Entered graph on thread ${state.threadId}`,
    durationMs: 1,
  });

  state = plannerNode(state, userQuery);
  const afterPlanner = routeAfterPlanner(state);
  trace.push({
    node: 'planner',
    nextEdge: `planner -> ${afterPlanner}`,
    summary:
      afterPlanner === 'responder'
        ? 'Detected follow-up recap; reusing persisted thread sources'
        : `Planned ${state.researchPlan.length} sub-queries for execution`,
    durationMs: 18,
  });

  if (afterPlanner === 'researcher') {
    let guard = 0;
    let nextNode: 'researcher' | 'error_recovery' | 'responder' = 'researcher';

    while (nextNode !== 'responder' && guard < 6) {
      guard += 1;
      if (nextNode === 'researcher') {
        state = researcherNode(state);
        nextNode = routeAfterResearcher(state);
        trace.push({
          node: 'researcher',
          nextEdge: `researcher -> ${nextNode}`,
          summary: state.lastError
            ? `Captured tool fault: ${state.lastError}`
            : `Completed research step ${state.completedSteps}/${state.maxSteps}`,
          durationMs: state.lastError ? 2500 : 35,
        });
      } else if (nextNode === 'error_recovery') {
        state = errorRecoveryNode(state);
        nextNode = routeAfterRecovery(state);
        trace.push({
          node: 'error_recovery',
          nextEdge: `error_recovery -> ${nextNode}`,
          summary: `Recovered from tool timeout (retry ${state.retryCount}); applied local document fallback`,
          durationMs: 14,
        });
      }
    }
  }

  state = responderNode(state);
  trace.push({
    node: 'responder',
    nextEdge: 'responder -> END',
    summary: `Synthesized cited answer from ${state.sources.length} sources`,
    durationMs: 22,
  });
  trace.push({
    node: 'END',
    nextEdge: 'checkpoint saved',
    summary: `Persisted state for thread ${state.threadId}`,
    durationMs: 1,
  });

  return {
    state,
    trace,
    newSourcesCount: state.sources.length - beforeSourceCount,
  };
}
