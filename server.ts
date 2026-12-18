import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import JSZip from 'jszip';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

import { executeDocumentRetrieval, executeWebSearch, ToolTimeoutError } from './src/agent/corpus';
import {
  createInitialResearchState,
  mergeSources,
  routeAfterPlanner,
  routeAfterRecovery,
  routeAfterResearcher,
  runDeterministicResearchGraph,
  errorRecoveryNode,
} from './src/agent/graphEngine';
import type {
  DeliverableFile,
  EngineMode,
  NodeTraceEvent,
  ResearchState,
  SourceRecord,
  ToolExecutionLog,
} from './src/agent/types';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DELIVERABLES_DIR = path.resolve(process.cwd(), 'deliverables', 'python_langgraph');

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets or switch to Local Graph mode.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function runGeminiResearchGraph(
  prevState: ResearchState,
  userQuery: string,
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
  options: { simulateToolError?: boolean; maxSteps?: number }
): Promise<{ state: ResearchState; trace: NodeTraceEvent[]; newSourcesCount: number }> {
  const ai = getGeminiClient();
  const beforeSourceCount = prevState.sources.length;
  const trace: NodeTraceEvent[] = [];

  let state: ResearchState = {
    ...prevState,
    topic: userQuery,
    maxSteps: options.maxSteps ?? prevState.maxSteps ?? 2,
    simulateToolError: Boolean(options.simulateToolError),
    completedSteps: 0,
    lastError: null,
    retryCount: 0,
  };

  trace.push({
    node: 'START',
    nextEdge: 'START -> planner',
    summary: `Entered Gemini StateGraph on thread ${state.threadId}`,
    durationMs: 1,
  });

  // Node 1: Planner (Gemini structured JSON output)
  const planStart = Date.now();
  const recentHistoryText = conversationHistory
    .slice(-4)
    .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 300)}`)
    .join('\n');

  const planInteraction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    generation_config: { thinking_level: 'low' },
    system_instruction:
      'You are the Planner node of a LangGraph Research Assistant. Decide if new tool research is needed or if existing sources suffice for a quick recap, and produce 1-2 concise sub-queries.',
    input: `Conversation history:\n${recentHistoryText || '(none)'}\n\nExisting source count: ${state.sources.length}\nUser query: ${userQuery}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          needsMoreResearch: { type: 'boolean' },
          subQueries: {
            type: 'array',
            items: { type: 'string' },
          },
          rationale: { type: 'string' },
        },
        required: ['needsMoreResearch', 'subQueries', 'rationale'],
      },
    },
  });

  let planData: { needsMoreResearch: boolean; subQueries: string[]; rationale: string } = {
    needsMoreResearch: true,
    subQueries: [userQuery],
    rationale: 'Execute grounded research across local docs and web search.',
  };
  try {
    const parsed = JSON.parse(planInteraction.output_text?.trim() || '{}');
    if (typeof parsed.needsMoreResearch === 'boolean' && Array.isArray(parsed.subQueries)) {
      planData = {
        needsMoreResearch: parsed.needsMoreResearch,
        subQueries: parsed.subQueries.slice(0, state.maxSteps),
        rationale: String(parsed.rationale || ''),
      };
    }
  } catch {
    // Keep safe fallback plan if model returned malformed JSON
  }

  state = {
    ...state,
    researchPlan: planData.subQueries.length > 0 ? planData.subQueries : [userQuery],
    needsMoreResearch: planData.needsMoreResearch,
  };

  const afterPlanner = routeAfterPlanner(state);
  trace.push({
    node: 'planner',
    nextEdge: `planner -> ${afterPlanner}`,
    summary:
      afterPlanner === 'responder'
        ? `Skipped retrieval: ${planData.rationale || 'reusing existing thread sources'}`
        : `Planned ${state.researchPlan.length} sub-queries (${planData.rationale || 'multi-tool execution'})`,
    durationMs: Math.max(10, Date.now() - planStart),
  });

  // Node 2 & 3: Researcher + Conditional Error Recovery Loop using Gemini Function Calling
  const researchTools = [
    {
      type: 'function' as const,
      name: 'document_retrieval',
      description:
        'Retrieve relevant technical excerpts and citations from the local indexed knowledge corpus.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Focused search query for local docs' },
          maxResults: { type: 'integer', description: 'Number of documents to return (1-3)' },
        },
        required: ['query'],
      },
    },
    {
      type: 'function' as const,
      name: 'web_search',
      description:
        'Search external web articles for benchmarks, architecture comparisons, and recent engineering patterns.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Web search query' },
        },
        required: ['query'],
      },
    },
  ];

  if (afterPlanner === 'researcher') {
    let guard = 0;
    let nextNode: 'researcher' | 'error_recovery' | 'responder' = 'researcher';

    while (nextNode !== 'responder' && guard < 4) {
      guard += 1;

      if (nextNode === 'researcher') {
        const stepStart = Date.now();
        const stepIdx = state.completedSteps;
        const subQuery = state.researchPlan[stepIdx] ?? userQuery;

        const toolTurn = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          store: false,
          generation_config: { thinking_level: 'low' },
          system_instruction:
            'You are the Researcher node. Call BOTH document_retrieval and web_search to gather grounded sources for the given sub-query.',
          input: `Execute research step ${stepIdx + 1} for sub-query: "${subQuery}"`,
          tools: researchTools,
        });

        const functionCalls = (toolTurn.steps ?? []).filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call'
        );

        // Ensure at least document_retrieval and web_search run if model only called one
        const requestedNames = new Set(functionCalls.map((c) => c.name));
        const newLogs: ToolExecutionLog[] = [];
        let nextEvidence = [...state.evidence];
        let nextSources = [...state.sources];
        let caughtError: string | null = null;

        for (const call of functionCalls) {
          const args = (call.arguments ?? {}) as Record<string, unknown>;
          const q = typeof args.query === 'string' && args.query.trim() ? args.query : subQuery;

          if (call.name === 'document_retrieval') {
            const docRes = executeDocumentRetrieval(
              q,
              typeof args.maxResults === 'number' ? args.maxResults : 2
            );
            nextEvidence = [...nextEvidence, ...docRes.findings];
            nextSources = mergeSources(nextSources, docRes.sources);
            newLogs.push({
              step: stepIdx + 1,
              toolName: 'document_retrieval',
              query: q,
              status: 'success',
              latencyMs: 14,
              detail: `Gemini called document_retrieval -> ${docRes.sources.length} local docs`,
            });
          } else if (call.name === 'web_search') {
            const shouldFail = state.simulateToolError && state.retryCount === 0;
            try {
              const webRes = executeWebSearch(q, shouldFail);
              nextEvidence = [...nextEvidence, ...webRes.findings];
              nextSources = mergeSources(nextSources, webRes.sources);
              newLogs.push({
                step: stepIdx + 1,
                toolName: 'web_search',
                query: q,
                status: 'success',
                latencyMs: webRes.latencyMs,
                detail: `Gemini called web_search -> ${webRes.sources.length} web results`,
              });
            } catch (err) {
              caughtError = err instanceof ToolTimeoutError ? err.message : String(err);
              newLogs.push({
                step: stepIdx + 1,
                toolName: 'web_search',
                query: q,
                status: 'error',
                latencyMs: 2500,
                detail: caughtError,
              });
            }
          }
        }

        if (!requestedNames.has('document_retrieval')) {
          const docRes = executeDocumentRetrieval(subQuery, 2);
          nextEvidence = [...nextEvidence, ...docRes.findings];
          nextSources = mergeSources(nextSources, docRes.sources);
          newLogs.push({
            step: stepIdx + 1,
            toolName: 'document_retrieval',
            query: subQuery,
            status: 'success',
            latencyMs: 10,
            detail: `Retrieved ${docRes.sources.length} local docs`,
          });
        }
        if (!requestedNames.has('web_search') && !caughtError) {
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
              detail: `Fetched ${webRes.sources.length} web results`,
            });
          } catch (err) {
            caughtError = err instanceof ToolTimeoutError ? err.message : String(err);
            newLogs.push({
              step: stepIdx + 1,
              toolName: 'web_search',
              query: subQuery,
              status: 'error',
              latencyMs: 2500,
              detail: caughtError,
            });
          }
        }

        if (caughtError) {
          state = {
            ...state,
            evidence: nextEvidence,
            sources: nextSources,
            toolLogs: [...state.toolLogs, ...newLogs],
            lastError: caughtError,
            needsMoreResearch: true,
          };
        } else {
          const nextCompleted = stepIdx + 1;
          const moreNeeded =
            nextCompleted < Math.min(state.researchPlan.length, state.maxSteps);
          state = {
            ...state,
            completedSteps: nextCompleted,
            evidence: nextEvidence,
            sources: nextSources,
            toolLogs: [...state.toolLogs, ...newLogs],
            lastError: null,
            needsMoreResearch: moreNeeded,
          };
        }

        nextNode = routeAfterResearcher(state);
        trace.push({
          node: 'researcher',
          nextEdge: `researcher -> ${nextNode}`,
          summary: state.lastError
            ? `Captured tool fault: ${state.lastError}`
            : `Executed Gemini tool calls for step ${state.completedSteps}/${state.maxSteps}`,
          durationMs: Math.max(15, Date.now() - stepStart),
        });
      } else if (nextNode === 'error_recovery') {
        const recStart = Date.now();
        state = errorRecoveryNode(state);
        nextNode = routeAfterRecovery(state);
        trace.push({
          node: 'error_recovery',
          nextEdge: `error_recovery -> ${nextNode}`,
          summary: `Recovered from tool timeout (retry ${state.retryCount}); applied local document fallback`,
          durationMs: Math.max(8, Date.now() - recStart),
        });
      }
    }
  }

  // Node 4: Responder (Gemini grounded synthesis)
  const respStart = Date.now();
  const sourcesText = state.sources
    .map((s: SourceRecord, i: number) => `[${i + 1}] ${s.title} (${s.tool}) — ${s.url}\nSnippet: ${s.snippet}`)
    .join('\n\n');
  const hadRecovery = state.toolLogs.slice(-5).some((l) => l.status === 'recovered');

  const synthInteraction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
    generation_config: { thinking_level: 'low' },
    system_instruction:
      'You are the Responder node of a LangGraph Research Assistant. Write a clear, concise, well-structured Markdown research answer grounded strictly in the provided evidence and conversation history. Cite sources inline using [1], [2], etc. If a tool recovery occurred, briefly note how the agent degraded gracefully.',
    input: [
      `Conversation History:\n${recentHistoryText || '(new thread)'}`,
      `Current Research Question: ${userQuery}`,
      `Collected Evidence:\n${state.evidence.slice(-8).map((e) => `- ${e}`).join('\n')}`,
      `Verified Sources:\n${sourcesText}`,
      `Graceful Error Recovery Triggered This Turn: ${hadRecovery ? 'Yes (web_search timed out; resolved via local document fallback)' : 'No'}`,
    ].join('\n\n'),
  });

  const finalAnswer =
    synthInteraction.output_text?.trim() ||
    'Unable to synthesize a response from the collected evidence.';

  state = {
    ...state,
    finalAnswer,
  };

  trace.push({
    node: 'responder',
    nextEdge: 'responder -> END',
    summary: `Gemini synthesized cited brief from ${state.sources.length} sources`,
    durationMs: Math.max(15, Date.now() - respStart),
  });
  trace.push({
    node: 'END',
    nextEdge: 'checkpoint saved',
    summary: `Persisted thread ${state.threadId} state`,
    durationMs: 1,
  });

  return {
    state,
    trace,
    newSourcesCount: state.sources.length - beforeSourceCount,
  };
}

function loadDeliverables(): DeliverableFile[] {
  if (!fs.existsSync(DELIVERABLES_DIR)) {
    return [];
  }
  const orderedNames = [
    'state.py',
    'tools.py',
    'graph.py',
    'main.py',
    'test_agent.py',
    'requirements.txt',
    'README.md',
    'WRITEUP.md',
  ];
  const entries = fs.readdirSync(DELIVERABLES_DIR);
  const sorted = entries.sort((a, b) => {
    const ia = orderedNames.indexOf(a);
    const ib = orderedNames.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return sorted
    .filter((file) => fs.statSync(path.join(DELIVERABLES_DIR, file)).isFile())
    .map((file) => {
      const ext = path.extname(file);
      const language =
        ext === '.py' ? 'python' : ext === '.md' ? 'markdown' : 'text';
      return {
        name: file,
        path: `deliverables/python_langgraph/${file}`,
        language,
        content: fs.readFileSync(path.join(DELIVERABLES_DIR, file), 'utf-8'),
      };
    });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/agent/run', async (req, res) => {
    try {
      const {
        threadId,
        query,
        prevState,
        history,
        engine = 'local',
        simulateToolError = false,
        maxSteps = 2,
      } = req.body ?? {};

      if (typeof query !== 'string' || query.trim().length === 0) {
        return res.status(400).json({ error: 'Please enter a research topic or follow-up question.' });
      }
      const cleanQuery = query.trim();
      const safeThreadId =
        typeof threadId === 'string' && threadId.trim()
          ? threadId.trim()
          : `thread-${Date.now()}`;

      const baseState: ResearchState =
        prevState && typeof prevState === 'object'
          ? {
              ...createInitialResearchState(safeThreadId),
              ...prevState,
              threadId: safeThreadId,
            }
          : createInitialResearchState(safeThreadId);

      const selectedEngine: EngineMode = engine === 'gemini' ? 'gemini' : 'local';

      if (selectedEngine === 'gemini') {
        const safeHistory = Array.isArray(history) ? history : [];
        const result = await runGeminiResearchGraph(baseState, cleanQuery, safeHistory, {
          simulateToolError: Boolean(simulateToolError),
          maxSteps: Number(maxSteps) || 2,
        });
        return res.json({
          ...result,
          engineUsed: 'gemini',
        });
      }

      const result = runDeterministicResearchGraph(baseState, cleanQuery, {
        simulateToolError: Boolean(simulateToolError),
        maxSteps: Number(maxSteps) || 2,
      });
      return res.json({
        ...result,
        engineUsed: 'local',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected server error while running the agent.';
      const status = message.includes('GEMINI_API_KEY') ? 400 : 500;
      return res.status(status).json({ error: message });
    }
  });

  app.get('/api/deliverables', (_req, res) => {
    const files = loadDeliverables();
    res.json({ files });
  });

  app.get('/api/deliverables/zip', async (_req, res) => {
    try {
      const files = loadDeliverables();
      const zip = new JSZip();
      const folder = zip.folder('langgraph-research-assistant');
      if (folder) {
        for (const f of files) {
          folder.file(f.name, f.content);
        }
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="langgraph-research-assistant.zip"'
      );
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to build zip archive';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
