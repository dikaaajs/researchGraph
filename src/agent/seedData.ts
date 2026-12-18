import { runDeterministicResearchGraph, createInitialResearchState } from './graphEngine';
import type { ResearchThread } from './types';

export const SUGGESTED_PROMPTS = [
  {
    label: 'Multi-step persistence',
    query: 'How does LangGraph persist conversation state across multi-turn sessions?',
    simulateError: false,
  },
  {
    label: 'Planner vs ReAct',
    query: 'Compare Planner-Researcher-Responder architectures against single-loop ReAct agents.',
    simulateError: false,
  },
  {
    label: 'Follow-up recap (fast path)',
    query: 'List the sources we found so far',
    simulateError: false,
  },
  {
    label: 'Tool timeout recovery',
    query: 'How should research agents recover gracefully from external web_search timeouts?',
    simulateError: true,
  },
];

export function createSeedThread(): ResearchThread {
  const threadId = 'thread-demo-84a2';
  const initState = createInitialResearchState(threadId);
  const q1 = 'How does LangGraph persist conversation state and handle conditional routing?';
  const turn1 = runDeterministicResearchGraph(initState, q1, { maxSteps: 2 });

  const now = '2026-12-17T23:00:00.000Z';
  const t2 = '2026-12-17T23:00:04.000Z';

  return {
    threadId,
    title: 'LangGraph State Persistence & Routing',
    createdAt: now,
    updatedAt: t2,
    state: turn1.state,
    lastTrace: turn1.trace,
    messages: [
      {
        id: 'seed-msg-1',
        role: 'user',
        content: q1,
        timestamp: now,
        turnNumber: 1,
      },
      {
        id: 'seed-msg-2',
        role: 'assistant',
        content: turn1.state.finalAnswer,
        timestamp: t2,
        turnNumber: 1,
        engineUsed: 'local',
        trace: turn1.trace,
        toolLogs: turn1.state.toolLogs,
        sourcesAddedCount: turn1.newSourcesCount,
      },
    ],
  };
}
