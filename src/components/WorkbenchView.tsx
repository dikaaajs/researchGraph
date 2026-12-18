import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { SUGGESTED_PROMPTS } from '../agent/seedData';
import type { EngineMode, ResearchThread } from '../agent/types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { StateGraphDiagram } from './StateGraphDiagram';

type InspectorTab = 'sources' | 'logs' | 'state';

interface WorkbenchViewProps {
  threads: ResearchThread[];
  activeThread: ResearchThread;
  geminiConfigured: boolean;
  engineMode: EngineMode;
  onEngineModeChange: (mode: EngineMode) => void;
  onSelectThread: (threadId: string) => void;
  onCreateThread: () => void;
  onDeleteThread: (threadId: string) => void;
  onRunQuery: (query: string, simulateToolError: boolean) => Promise<void>;
  isRunning: boolean;
  apiError: string | null;
}

export function WorkbenchView({
  threads,
  activeThread,
  geminiConfigured,
  engineMode,
  onEngineModeChange,
  onSelectThread,
  onCreateThread,
  onDeleteThread,
  onRunQuery,
  isRunning,
  apiError,
}: WorkbenchViewProps) {
  const [queryInput, setQueryInput] = useState('');
  const [simulateError, setSimulateError] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('sources');
  const [highlightedSourceIdx, setHighlightedSourceIdx] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    if (!trimmed) {
      setValidationError('Please enter a research topic or follow-up question.');
      return;
    }
    setValidationError(null);
    const currentSimError = simulateError;
    setQueryInput('');
    setSimulateError(false);
    await onRunQuery(trimmed, currentSimError);
  };

  const handlePresetClick = async (presetQuery: string, presetError: boolean) => {
    setValidationError(null);
    setQueryInput('');
    setSimulateError(false);
    await onRunQuery(presetQuery, presetError);
  };

  const handleCitationClick = (citeNumber: number) => {
    setInspectorTab('sources');
    setHighlightedSourceIdx(citeNumber - 1);
  };

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)_350px] min-h-0">
      {/* Left Sidebar: Persisted Thread Checkpoints */}
      <aside
        aria-label="Persisted conversation threads"
        className="border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col min-h-0"
      >
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-slate-900">Saved Threads</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {threads.length} {threads.length === 1 ? 'checkpoint' : 'checkpoints'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateThread}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Thread</span>
          </button>
        </div>

        <ul className="p-2 space-y-1 overflow-y-auto flex-1 max-h-48 lg:max-h-none">
          {threads.map((thread) => {
            const isSelected = thread.threadId === activeThread.threadId;
            const turnCount = thread.messages.filter((m) => m.role === 'user').length;
            return (
              <li key={thread.threadId} className="group flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectThread(thread.threadId)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`flex-1 text-left px-3 py-2 rounded-md transition-colors cursor-pointer min-w-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    isSelected
                      ? 'bg-blue-50 text-slate-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-medium truncate">{thread.title}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums truncate mt-0.5">
                    {turnCount} {turnCount === 1 ? 'turn' : 'turns'} · {thread.state.sources.length} sources
                  </div>
                </button>
                {threads.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.threadId)}
                    aria-label={`Delete thread ${thread.title}`}
                    className="p-2 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Center Column: StateGraph Diagram + Multi-Turn Conversation + Composer */}
      <main className="flex flex-col min-w-0 min-h-0 bg-slate-50">
        <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-5">
          {/* Graph Topology */}
          <StateGraphDiagram trace={activeThread.lastTrace} isRunning={isRunning} />

          {/* Trace Breadcrumb Strip */}
          {activeThread.lastTrace.length > 0 ? (
            <div
              aria-label="Latest execution path"
              className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
            >
              <span className="font-medium text-slate-600">Latest path:</span>
              {activeThread.lastTrace.map((ev, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                  <span
                    className={
                      ev.node === 'error_recovery'
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-800 font-medium'
                    }
                  >
                    {ev.node}
                  </span>
                  {idx < activeThread.lastTrace.length - 1 ? (
                    <span className="text-slate-400" aria-hidden="true">
                      →
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          ) : null}

          {/* Conversation Messages or Empty State */}
          {activeThread.messages.length === 0 ? (
            <section
              aria-label="Start a new research thread"
              className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
            >
              <div>
                <h1 className="text-base font-semibold text-slate-900">
                  Start a Multi-Step Research Session
                </h1>
                <p className="text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
                  Enter any research question below. The Planner decomposes your topic, the Researcher invokes{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">document_retrieval</code>{' '}
                  and{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">web_search</code>,
                  and the Responder synthesizes a cited brief persisted under{' '}
                  <span className="font-mono text-xs text-slate-800">{activeThread.threadId}</span>.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Try a verification scenario:</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SUGGESTED_PROMPTS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={isRunning}
                      onClick={() => handlePresetClick(preset.query, preset.simulateError)}
                      className="text-left p-3 border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 rounded-lg transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      <div className="text-xs font-semibold text-slate-900">{preset.label}</div>
                      <div className="text-xs text-slate-600 mt-0.5 line-clamp-2">{preset.query}</div>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <div className="space-y-4" data-testid="conversation-messages">
              {activeThread.messages.map((msg) => (
                <article
                  key={msg.id}
                  className={`border rounded-lg p-4 ${
                    msg.role === 'user'
                      ? 'bg-slate-100/80 border-slate-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {msg.role === 'user' ? 'Research Query' : 'Research Assistant'}
                    </span>
                    <span className="tabular-nums">
                      Turn {msg.turnNumber}
                      {msg.engineUsed ? ` · ${msg.engineUsed === 'gemini' ? 'Gemini + Tools' : 'Local Graph'}` : ''}
                      {typeof msg.sourcesAddedCount === 'number'
                        ? ` · +${msg.sourcesAddedCount} sources`
                        : ''}
                    </span>
                  </div>

                  {msg.role === 'user' ? (
                    <p className="text-sm text-slate-900 font-medium">{msg.content}</p>
                  ) : (
                    <MarkdownRenderer
                      content={msg.content}
                      onCitationClick={handleCitationClick}
                    />
                  )}
                </article>
              ))}

              {/* Quick follow-up suggestions when thread has messages */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-500">Follow-ups:</span>
                {SUGGESTED_PROMPTS.slice(2).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isRunning}
                    onClick={() => handlePresetClick(preset.query, preset.simulateError)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {apiError ? (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg p-3.5 text-xs text-red-800 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">Execution Error</div>
                <div className="mt-0.5">{apiError}</div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Research Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 bg-white p-4 space-y-3 shrink-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Execution engine">
              <button
                type="button"
                onClick={() => onEngineModeChange('local')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  engineMode === 'local'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Local Graph
              </button>
              <button
                type="button"
                onClick={() => onEngineModeChange('gemini')}
                disabled={!geminiConfigured}
                title={
                  geminiConfigured
                    ? 'Use Gemini Interactions API with tool calling'
                    : 'Configure GEMINI_API_KEY in Settings > Secrets to enable Live Gemini'
                }
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  engineMode === 'gemini'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gemini + Tools
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simulateError}
                onChange={(e) => setSimulateError(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Simulate tool timeout (test recovery)</span>
            </label>
          </div>

          <div>
            <label htmlFor="research-topic-input" className="sr-only">
              Research topic or follow-up question
            </label>
            <div className="flex gap-2 items-end">
              <textarea
                id="research-topic-input"
                rows={2}
                value={queryInput}
                onChange={(e) => {
                  setQueryInput(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
                placeholder="Ask a research question or follow up on this thread..."
                className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 resize-none"
              />
              <button
                type="submit"
                disabled={isRunning}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isRunning ? 'Running...' : 'Run Research'}</span>
              </button>
            </div>
            {validationError ? (
              <p role="alert" className="text-xs text-red-600 mt-1.5">
                {validationError}
              </p>
            ) : null}
          </div>
        </form>
      </main>

      {/* Right Inspector: Sources, Tool Execution Logs, Persisted Thread State */}
      <aside
        aria-label="Research sources and state inspector"
        className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col min-h-0"
      >
        <div className="p-3 border-b border-slate-200">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'sources'}
              onClick={() => setInspectorTab('sources')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                inspectorTab === 'sources'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sources ({activeThread.state.sources.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'logs'}
              onClick={() => setInspectorTab('logs')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                inspectorTab === 'logs'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tool Logs ({activeThread.state.toolLogs.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'state'}
              onClick={() => setInspectorTab('state')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                inspectorTab === 'state'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              State JSON
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {inspectorTab === 'sources' ? (
            activeThread.state.sources.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Verified sources returned by <code className="font-mono">document_retrieval</code> and{' '}
                <code className="font-mono">web_search</code> will appear here and persist across turns.
              </p>
            ) : (
              <ol className="space-y-3" data-testid="sources-list">
                {activeThread.state.sources.map((src, idx) => {
                  const isHighlighted = highlightedSourceIdx === idx;
                  return (
                    <li
                      key={src.url}
                      className={`p-3 rounded-lg border transition-colors ${
                        isHighlighted
                          ? 'border-blue-500 bg-blue-50/40'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="text-xs font-semibold text-slate-900 hover:text-blue-700 inline-flex items-start gap-1"
                        >
                          <span className="font-mono text-slate-500 tabular-nums">[{idx + 1}]</span>
                          <span>{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                        </a>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 font-mono">
                        {src.tool} · {src.id}
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{src.snippet}</p>
                    </li>
                  );
                })}
              </ol>
            )
          ) : null}

          {inspectorTab === 'logs' ? (
            activeThread.state.toolLogs.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Tool invocations and error recovery events will be audited here as the graph runs.
              </p>
            ) : (
              <ul className="space-y-2.5" data-testid="tool-logs-list">
                {activeThread.state.toolLogs.map((log, idx) => (
                  <li key={idx} className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">{log.toolName}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                          log.status === 'success'
                            ? 'text-green-700'
                            : log.status === 'recovered'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {log.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : log.status === 'recovered' ? (
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{log.status}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-500">{log.latencyMs}ms</span>
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      Step {log.step} · {log.query}
                    </div>
                    <p className="text-xs text-slate-700">{log.detail}</p>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {inspectorTab === 'state' ? (
            <div className="space-y-2">
              <div className="text-xs text-slate-500">
                Persisted checkpoint for <span className="font-mono text-slate-800">{activeThread.threadId}</span>
              </div>
              <pre className="p-3 rounded-lg border border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-800 overflow-x-auto leading-relaxed">
                {JSON.stringify(
                  {
                    threadId: activeThread.state.threadId,
                    topic: activeThread.state.topic,
                    researchPlan: activeThread.state.researchPlan,
                    completedSteps: activeThread.state.completedSteps,
                    maxSteps: activeThread.state.maxSteps,
                    retryCount: activeThread.state.retryCount,
                    lastError: activeThread.state.lastError,
                    sourcesCount: activeThread.state.sources.length,
                    evidenceCount: activeThread.state.evidence.length,
                    toolLogsCount: activeThread.state.toolLogs.length,
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
