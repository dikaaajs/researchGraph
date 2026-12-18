import { StateGraphDiagram } from './StateGraphDiagram';

export function WriteupView() {
  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 py-8 px-4 lg:px-8">
      <article className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-lg p-6 lg:p-10 space-y-8">
        <header className="border-b border-slate-200 pb-6 space-y-2">
          <p className="text-xs font-medium text-slate-500">
            Architecture &amp; Engineering Write-Up · LangGraph Research Assistant
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Stateful Multi-Step Research Agent with Conditional Error Recovery
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
            Design summary covering graph topology, typed state management, tool-calling
            trade-offs, fault isolation, and roadmap improvements.
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">1. Graph Architecture</h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            The agent is structured as a 4-node cyclic <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">StateGraph</code>{' '}
            (<code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">planner</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">researcher</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">error_recovery</code>, and{' '}
            <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">responder</code>)
            backed by a <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">MemorySaver</code>{' '}
            checkpointer keyed on <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">thread_id</code>.
            Three conditional edges govern execution: skipping redundant retrieval on meta follow-ups,
            looping up to <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">max_steps</code>{' '}
            for multi-hop sub-queries, and routing tool faults into isolated recovery.
          </p>
          <StateGraphDiagram trace={[]} isRunning={false} />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">2. Design Decisions &amp; Trade-Offs</h2>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <th className="py-2.5 px-4">Decision</th>
                  <th className="py-2.5 px-4">Rationale</th>
                  <th className="py-2.5 px-4">Trade-Off Accepted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs text-slate-700">
                <tr>
                  <td className="py-3 px-4 font-semibold text-slate-900 align-top">
                    Separate evidence &amp; sources from messages
                  </td>
                  <td className="py-3 px-4 leading-relaxed align-top">
                    Keeps raw tool payloads out of chat history while deduplicating citations by URL via{' '}
                    <code className="font-mono">merge_sources</code>.
                  </td>
                  <td className="py-3 px-4 leading-relaxed align-top">
                    Requires custom TypedDict reducers instead of a minimal <code className="font-mono">MessagesState</code>.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-slate-900 align-top">
                    4-node Planner-Researcher-Responder vs ReAct
                  </td>
                  <td className="py-3 px-4 leading-relaxed align-top">
                    Explicit sub-query planning and <code className="font-mono">max_steps</code> guardrails
                    guarantee bounded latency and predictable token usage.
                  </td>
                  <td className="py-3 px-4 leading-relaxed align-top">
                    Less open-ended improvisation than an unconstrained ReAct loop.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-slate-900 align-top">
                    Thread-keyed checkpointer (<code className="font-mono">MemorySaver</code>)
                  </td>
                  <td className="py-3 px-4 leading-relaxed align-top">
                    Keeps node functions pure and enables zero-config multi-turn persistence across{' '}
                    <code className="font-mono">thread_id</code> sessions.
                  </td>
                  <td className="py-3 px-4 leading-relaxed align-top">
                    In-memory checkpoints reset on restart unless swapped to <code className="font-mono">SqliteSaver</code>.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-slate-900">
            3. Key Challenge &amp; How It Was Solved
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            <strong>Challenge:</strong> When <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">web_search</code>{' '}
            raises a <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">ToolTimeoutError</code>{' '}
            mid-execution, letting the exception bubble out aborts the entire graph invocation before the
            checkpointer commits, discarding valid findings already returned by{' '}
            <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">document_retrieval</code>.
          </p>
          <p className="text-sm text-slate-700 leading-relaxed">
            <strong>Solution:</strong> The <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">researcher</code>{' '}
            node catches tool timeouts explicitly, commits partial evidence and sources to state, writes the
            diagnostic to <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">last_error</code>,
            and yields to <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">route_after_researcher</code>.
            The conditional edge routes to <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">error_recovery</code>,
            which logs a <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">recovered</code> audit event,
            runs a local corpus fallback, clears <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">last_error</code>,
            and hands off cleanly to <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">responder</code>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-slate-900">4. Improvements With More Time</h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
            <li>
              <strong>Durable Checkpointing &amp; Time-Travel:</strong> Replace{' '}
              <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">MemorySaver</code> with{' '}
              <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">AsyncPostgresSaver</code> to support
              checkpoint forking and replay across server restarts.
            </li>
            <li>
              <strong>Parallel Fan-Out via LangGraph <code className="font-mono text-xs">Send</code>:</strong>{' '}
              Dispatch planned sub-queries concurrently rather than sequentially to cut multi-hop latency.
            </li>
            <li>
              <strong>Hybrid Retrieval + Citation Verification:</strong> Upgrade local retrieval to dense
              vector + BM25 reranking and add a post-responder verifier edge confirming every inline citation
              matches its source snippet.
            </li>
          </ul>
        </section>
      </article>
    </main>
  );
}
