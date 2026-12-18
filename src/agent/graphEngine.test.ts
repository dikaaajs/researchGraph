import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialResearchState,
  mergeSources,
  runDeterministicResearchGraph,
} from './graphEngine';

test('mergeSources deduplicates sources by URL across turns', () => {
  const s1 = [
    {
      id: '1',
      title: 'Doc A',
      url: 'https://example.org/a',
      tool: 'document_retrieval' as const,
      snippet: 'snippet a',
      retrievedAt: '2026-01-01T00:00:00Z',
    },
  ];
  const s2 = [
    {
      id: '1b',
      title: 'Doc A Duplicate',
      url: 'https://example.org/a',
      tool: 'web_search' as const,
      snippet: 'snippet a2',
      retrievedAt: '2026-01-01T00:01:00Z',
    },
    {
      id: '2',
      title: 'Doc B',
      url: 'https://example.org/b',
      tool: 'web_search' as const,
      snippet: 'snippet b',
      retrievedAt: '2026-01-01T00:01:00Z',
    },
  ];
  const merged = mergeSources(s1, s2);
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((m) => m.url),
    ['https://example.org/a', 'https://example.org/b']
  );
});

test('multi-step graph invokes both tools and persists state across turns', () => {
  const init = createInitialResearchState('thread-test-1');
  const turn1 = runDeterministicResearchGraph(
    init,
    'How does LangGraph handle state persistence?'
  );

  assert.ok(turn1.state.sources.length >= 2);
  assert.ok(turn1.state.toolLogs.some((l) => l.toolName === 'document_retrieval'));
  assert.ok(turn1.state.toolLogs.some((l) => l.toolName === 'web_search'));
  assert.ok(turn1.trace.some((t) => t.node === 'planner'));
  assert.ok(turn1.trace.some((t) => t.node === 'researcher'));
  assert.ok(turn1.trace.some((t) => t.node === 'responder'));

  // Turn 2 meta follow-up skips redundant researcher loop while preserving sources
  const turn2 = runDeterministicResearchGraph(
    turn1.state,
    'List the sources we found so far'
  );
  assert.equal(turn2.state.sources.length, turn1.state.sources.length);
  assert.ok(turn2.trace.some((t) => t.nextEdge === 'planner -> responder'));
});

test('graph handles simulated web_search timeout via error_recovery edge', () => {
  const init = createInitialResearchState('thread-err-1');
  const res = runDeterministicResearchGraph(
    init,
    'How do agents recover from external API timeouts?',
    { simulateToolError: true }
  );

  assert.equal(res.state.lastError, null);
  assert.ok(res.state.toolLogs.some((l) => l.status === 'error'));
  assert.ok(res.state.toolLogs.some((l) => l.status === 'recovered'));
  assert.ok(res.trace.some((t) => t.node === 'error_recovery'));
  assert.ok(res.state.finalAnswer.includes('Recovery Note'));
});
