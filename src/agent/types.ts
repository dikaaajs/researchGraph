export type GraphNodeId =
  | 'START'
  | 'planner'
  | 'researcher'
  | 'error_recovery'
  | 'responder'
  | 'END';

export type EngineMode = 'gemini' | 'local';

export interface SourceRecord {
  id: string;
  title: string;
  url: string;
  tool: 'document_retrieval' | 'web_search' | 'google_search';
  snippet: string;
  retrievedAt: string;
}

export interface ToolExecutionLog {
  step: number;
  toolName: string;
  query: string;
  status: 'success' | 'error' | 'recovered';
  latencyMs: number;
  detail: string;
}

export interface NodeTraceEvent {
  node: GraphNodeId;
  nextEdge: string;
  summary: string;
  durationMs: number;
}

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  turnNumber: number;
  engineUsed?: EngineMode;
  trace?: NodeTraceEvent[];
  toolLogs?: ToolExecutionLog[];
  sourcesAddedCount?: number;
}

export interface ResearchState {
  threadId: string;
  topic: string;
  researchPlan: string[];
  completedSteps: number;
  maxSteps: number;
  evidence: string[];
  sources: SourceRecord[];
  toolLogs: ToolExecutionLog[];
  lastError: string | null;
  retryCount: number;
  needsMoreResearch: boolean;
  simulateToolError: boolean;
  finalAnswer: string;
}

export interface ResearchThread {
  threadId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatTurnMessage[];
  state: ResearchState;
  lastTrace: NodeTraceEvent[];
}

export interface DeliverableFile {
  name: string;
  path: string;
  language: string;
  content: string;
}
