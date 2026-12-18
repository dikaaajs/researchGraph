import { useEffect, useState } from 'react';
import { createInitialResearchState } from './agent/graphEngine';
import { createSeedThread } from './agent/seedData';
import type { EngineMode, ResearchThread } from './agent/types';
import { CodebaseView } from './components/CodebaseView';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { WorkbenchView } from './components/WorkbenchView';
import { WriteupView } from './components/WriteupView';

const STORAGE_KEY = 'researchgraph_threads_v1';

function loadInitialThreads(): ResearchThread[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ResearchThread[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fall back to deterministic seed thread on storage parse error
  }
  return [createSeedThread()];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workbench');
  const [threads, setThreads] = useState<ResearchThread[]>(loadInitialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => loadInitialThreads()[0].threadId
  );
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [engineMode, setEngineMode] = useState<EngineMode>('local');
  const [isRunning, setIsRunning] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
    } catch {
      // Ignore storage quota errors
    }
  }, [threads]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: { geminiConfigured?: boolean }) => {
        if (!active) return;
        const configured = Boolean(data.geminiConfigured);
        setGeminiConfigured(configured);
        if (configured) {
          setEngineMode('gemini');
        }
      })
      .catch(() => {
        // Keep local graph default if health check fails
      });
    return () => {
      active = false;
    };
  }, []);

  const activeThread =
    threads.find((t) => t.threadId === activeThreadId) ?? threads[0];

  const handleCreateThread = () => {
    const id = `thread-${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    const newThread: ResearchThread = {
      threadId: id,
      title: 'Untitled Research Thread',
      createdAt: now,
      updatedAt: now,
      messages: [],
      state: createInitialResearchState(id),
      lastTrace: [],
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(id);
    setApiError(null);
  };

  const handleDeleteThread = (threadId: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.threadId !== threadId);
      if (remaining.length === 0) {
        const fresh = createSeedThread();
        setActiveThreadId(fresh.threadId);
        return [fresh];
      }
      if (activeThreadId === threadId) {
        setActiveThreadId(remaining[0].threadId);
      }
      return remaining;
    });
  };

  const handleRunQuery = async (query: string, simulateToolError: boolean) => {
    const targetThread = activeThread;
    const turnNumber =
      targetThread.messages.filter((m) => m.role === 'user').length + 1;
    const userMsgId = `msg-u-${Date.now()}`;
    const now = new Date().toISOString();

    setApiError(null);
    setIsRunning(true);

    try {
      const response = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId: targetThread.threadId,
          query,
          prevState: targetThread.state,
          history: targetThread.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          engine: engineMode,
          simulateToolError,
          maxSteps: 2,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Agent execution failed.');
      }

      const assistantMsgId = `msg-a-${Date.now()}`;
      const replyTime = new Date().toISOString();

      setThreads((prev) =>
        prev.map((thread) => {
          if (thread.threadId !== targetThread.threadId) return thread;
          const updatedTitle =
            thread.messages.length === 0
              ? query.length > 44
                ? `${query.slice(0, 44)}...`
                : query
              : thread.title;

          return {
            ...thread,
            title: updatedTitle,
            updatedAt: replyTime,
            state: payload.state,
            lastTrace: payload.trace,
            messages: [
              ...thread.messages,
              {
                id: userMsgId,
                role: 'user',
                content: query,
                timestamp: now,
                turnNumber,
              },
              {
                id: assistantMsgId,
                role: 'assistant',
                content: payload.state.finalAnswer,
                timestamp: replyTime,
                turnNumber,
                engineUsed: payload.engineUsed,
                trace: payload.trace,
                toolLogs: payload.state.toolLogs,
                sourcesAddedCount: payload.newSourcesCount,
              },
            ],
          };
        })
      );
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to execute research graph.'
      );
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar activeTab={activeTab} onTabChange={setActiveTab} />

      {activeTab === 'workbench' ? (
        <WorkbenchView
          threads={threads}
          activeThread={activeThread}
          geminiConfigured={geminiConfigured}
          engineMode={engineMode}
          onEngineModeChange={setEngineMode}
          onSelectThread={(id) => {
            setActiveThreadId(id);
            setApiError(null);
          }}
          onCreateThread={handleCreateThread}
          onDeleteThread={handleDeleteThread}
          onRunQuery={handleRunQuery}
          isRunning={isRunning}
          apiError={apiError}
        />
      ) : null}

      {activeTab === 'codebase' ? <CodebaseView /> : null}
      {activeTab === 'writeup' ? <WriteupView /> : null}
    </div>
  );
}
