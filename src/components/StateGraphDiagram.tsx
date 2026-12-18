import { useState } from 'react';
import type { GraphNodeId, NodeTraceEvent } from '../agent/types';

interface StateGraphDiagramProps {
  trace: NodeTraceEvent[];
  isRunning: boolean;
}

const NODE_DETAILS: Record<
  Exclude<GraphNodeId, 'START' | 'END'>,
  { label: string; subtitle: string; description: string }
> = {
  planner: {
    label: 'planner',
    subtitle: 'Decompose & route',
    description:
      'Reads user query + persisted messages, generates focused sub-queries, or routes follow-up recaps straight to responder.',
  },
  researcher: {
    label: 'researcher',
    subtitle: 'Dual-tool execution',
    description:
      'Invokes document_retrieval and web_search tools, collects evidence, deduplicates sources, and captures tool errors.',
  },
  error_recovery: {
    label: 'error_recovery',
    subtitle: 'Fallback & retry',
    description:
      'Triggered on last_error via conditional edge. Applies bounded retry or local corpus fallback so the graph never crashes.',
  },
  responder: {
    label: 'responder',
    subtitle: 'Grounded synthesis',
    description:
      'Synthesizes accumulated evidence and verified citations [1..n] into a structured answer saved to the thread checkpoint.',
  },
};

export function StateGraphDiagram({ trace, isRunning }: StateGraphDiagramProps) {
  const [selectedNode, setSelectedNode] = useState<Exclude<GraphNodeId, 'START' | 'END'> | null>(
    null
  );

  const visitedNodes = new Set(trace.map((t) => t.node));
  const traversedEdges = new Set(trace.map((t) => t.nextEdge));
  const hadRecovery = visitedNodes.has('error_recovery');

  const nodeStyle = (id: GraphNodeId) => {
    if (isRunning && id === 'researcher') {
      return {
        fill: '#EFF6FF',
        stroke: '#2563EB',
        text: '#1E3A8A',
      };
    }
    if (id === 'error_recovery' && hadRecovery) {
      return {
        fill: '#FFFBEB',
        stroke: '#D97706',
        text: '#92400E',
      };
    }
    if (visitedNodes.has(id)) {
      return {
        fill: '#F0FDF4',
        stroke: '#16A34A',
        text: '#14532D',
      };
    }
    return {
      fill: '#FFFFFF',
      stroke: '#CBD5E1',
      text: '#334155',
    };
  };

  const edgeStroke = (edgeKey: string, isErrorEdge = false) => {
    if (traversedEdges.has(edgeKey)) {
      return isErrorEdge ? '#D97706' : '#16A34A';
    }
    return '#CBD5E1';
  };

  const plannerStyle = nodeStyle('planner');
  const researcherStyle = nodeStyle('researcher');
  const recoveryStyle = nodeStyle('error_recovery');
  const responderStyle = nodeStyle('responder');

  return (
    <section
      aria-label="LangGraph StateGraph topology"
      className="bg-white border border-slate-200 rounded-lg p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            LangGraph StateGraph Topology
          </h2>
          <p className="text-xs text-slate-500">
            4-node cyclic workflow · conditional routing · thread checkpointing
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span>
            {isRunning ? 'Executing graph nodes...' : `${trace.length} trace events recorded`}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox="0 -10 760 202"
          className="w-full h-auto select-none"
          role="img"
          aria-label="Interactive StateGraph diagram with planner, researcher, error_recovery, and responder nodes"
        >
          <defs>
            <marker
              id="arrow-slate"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#94A3B8" />
            </marker>
            <marker
              id="arrow-green"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#16A34A" />
            </marker>
            <marker
              id="arrow-amber"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#D97706" />
            </marker>
          </defs>

          {/* Edges */}
          {/* START -> planner */}
          <line
            x1="68"
            y1="56"
            x2="112"
            y2="56"
            stroke={edgeStroke('START -> planner')}
            strokeWidth="2"
            markerEnd={traversedEdges.has('START -> planner') ? 'url(#arrow-green)' : 'url(#arrow-slate)'}
          />

          {/* planner -> researcher */}
          <line
            x1="248"
            y1="56"
            x2="306"
            y2="56"
            stroke={edgeStroke('planner -> researcher')}
            strokeWidth="2"
            markerEnd={traversedEdges.has('planner -> researcher') ? 'url(#arrow-green)' : 'url(#arrow-slate)'}
          />
          <text x="277" y="47" textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
            plan
          </text>

          {/* planner -> responder (fast path) */}
          <path
            d="M 182 82 C 182 162, 578 162, 578 84"
            fill="none"
            stroke={edgeStroke('planner -> responder')}
            strokeWidth="1.75"
            strokeDasharray="4 3"
            markerEnd={traversedEdges.has('planner -> responder') ? 'url(#arrow-green)' : 'url(#arrow-slate)'}
          />
          <text x="380" y="176" textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
            conditional: follow-up recap (skip tools)
          </text>

          {/* researcher -> responder */}
          <line
            x1="454"
            y1="56"
            x2="510"
            y2="56"
            stroke={edgeStroke('researcher -> responder')}
            strokeWidth="2"
            markerEnd={traversedEdges.has('researcher -> responder') ? 'url(#arrow-green)' : 'url(#arrow-slate)'}
          />
          <text x="482" y="47" textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
            done
          </text>

          {/* researcher self-loop */}
          <path
            d="M 358 30 C 358 10, 404 10, 404 28"
            fill="none"
            stroke={edgeStroke('researcher -> researcher')}
            strokeWidth="1.75"
            markerEnd={traversedEdges.has('researcher -> researcher') ? 'url(#arrow-green)' : 'url(#arrow-slate)'}
          />
          <text x="381" y="4" textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
            next step
          </text>

          {/* researcher -> error_recovery */}
          <line
            x1="381"
            y1="82"
            x2="381"
            y2="112"
            stroke={edgeStroke('researcher -> error_recovery', true)}
            strokeWidth="2"
            markerEnd={traversedEdges.has('researcher -> error_recovery') ? 'url(#arrow-amber)' : 'url(#arrow-slate)'}
          />
          <text x="415" y="101" textAnchor="start" className="fill-slate-500 font-mono text-[9px]">
            last_error
          </text>

          {/* error_recovery -> responder */}
          <path
            d="M 454 136 L 555 136 L 555 84"
            fill="none"
            stroke={edgeStroke('error_recovery -> responder', true)}
            strokeWidth="2"
            markerEnd={traversedEdges.has('error_recovery -> responder') ? 'url(#arrow-amber)' : 'url(#arrow-slate)'}
          />
          <text x="505" y="129" textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
            fallback
          </text>

          {/* responder -> END */}
          <line
            x1="646"
            y1="56"
            x2="688"
            y2="56"
            stroke={edgeStroke('responder -> END')}
            strokeWidth="2"
            markerEnd={traversedEdges.has('responder -> END') ? 'url(#arrow-green)' : 'url(#arrow-slate)'}
          />

          {/* START terminal */}
          <circle cx="42" cy="56" r="24" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.5" />
          <text x="42" y="59" textAnchor="middle" className="fill-slate-700 font-mono text-[10px] font-semibold">
            START
          </text>

          {/* Node 1: planner */}
          <g
            className="cursor-pointer"
            onClick={() => setSelectedNode(selectedNode === 'planner' ? null : 'planner')}
          >
            <rect
              x="114"
              y="30"
              width="134"
              height="52"
              rx="8"
              fill={plannerStyle.fill}
              stroke={plannerStyle.stroke}
              strokeWidth="1.75"
            />
            <text x="181" y="52" textAnchor="middle" fill={plannerStyle.text} className="font-mono text-xs font-semibold">
              planner
            </text>
            <text x="181" y="69" textAnchor="middle" className="fill-slate-500 text-[10px]">
              Decompose query
            </text>
          </g>

          {/* Node 2: researcher */}
          <g
            className="cursor-pointer"
            onClick={() => setSelectedNode(selectedNode === 'researcher' ? null : 'researcher')}
          >
            <rect
              x="308"
              y="30"
              width="146"
              height="52"
              rx="8"
              fill={researcherStyle.fill}
              stroke={researcherStyle.stroke}
              strokeWidth="1.75"
            />
            <text x="381" y="52" textAnchor="middle" fill={researcherStyle.text} className="font-mono text-xs font-semibold">
              researcher
            </text>
            <text x="381" y="69" textAnchor="middle" className="fill-slate-500 text-[10px]">
              Tools &amp; citations
            </text>
          </g>

          {/* Node 3: error_recovery */}
          <g
            className="cursor-pointer"
            onClick={() =>
              setSelectedNode(selectedNode === 'error_recovery' ? null : 'error_recovery')
            }
          >
            <rect
              x="308"
              y="114"
              width="146"
              height="44"
              rx="8"
              fill={recoveryStyle.fill}
              stroke={recoveryStyle.stroke}
              strokeWidth="1.75"
            />
            <text x="381" y="133" textAnchor="middle" fill={recoveryStyle.text} className="font-mono text-xs font-semibold">
              error_recovery
            </text>
            <text x="381" y="148" textAnchor="middle" className="fill-slate-500 text-[10px]">
              Graceful fallback
            </text>
          </g>

          {/* Node 4: responder */}
          <g
            className="cursor-pointer"
            onClick={() => setSelectedNode(selectedNode === 'responder' ? null : 'responder')}
          >
            <rect
              x="512"
              y="30"
              width="134"
              height="52"
              rx="8"
              fill={responderStyle.fill}
              stroke={responderStyle.stroke}
              strokeWidth="1.75"
            />
            <text x="579" y="52" textAnchor="middle" fill={responderStyle.text} className="font-mono text-xs font-semibold">
              responder
            </text>
            <text x="579" y="69" textAnchor="middle" className="fill-slate-500 text-[10px]">
              Cited synthesis
            </text>
          </g>

          {/* END terminal */}
          <circle cx="716" cy="56" r="24" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.5" />
          <text x="716" y="59" textAnchor="middle" className="fill-slate-700 font-mono text-[10px] font-semibold">
            END
          </text>
        </svg>
      </div>

      {selectedNode ? (
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-start justify-between gap-4 text-xs">
          <div>
            <span className="font-mono font-semibold text-slate-900">
              {NODE_DETAILS[selectedNode].label}
            </span>
            <span className="text-slate-400 mx-2">·</span>
            <span className="text-slate-600">{NODE_DETAILS[selectedNode].description}</span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedNode(null)}
            className="text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            Close
          </button>
        </div>
      ) : null}
    </section>
  );
}
