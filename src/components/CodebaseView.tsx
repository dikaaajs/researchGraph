import { useEffect, useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import type { DeliverableFile } from '../agent/types';

export function CodebaseView() {
  const [files, setFiles] = useState<DeliverableFile[]>([]);
  const [selectedName, setSelectedName] = useState<string>('graph.py');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/deliverables')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load Python deliverable files.');
        return res.json();
      })
      .then((data: { files: DeliverableFile[] }) => {
        if (!active) return;
        const pythonFiles = data.files.filter((f) => f.name !== 'WRITEUP.md');
        setFiles(pythonFiles);
        if (pythonFiles.length > 0 && !pythonFiles.some((f) => f.name === selectedName)) {
          setSelectedName(pythonFiles[0].name);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to fetch deliverables');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedName]);

  const activeFile = files.find((f) => f.name === selectedName) ?? files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) {
    return (
      <div className="flex-1 p-8 max-w-6xl mx-auto w-full">
        <div className="border border-slate-200 bg-white rounded-lg p-6 text-sm text-slate-600">
          Loading Python LangGraph codebase...
        </div>
      </div>
    );
  }

  if (error || !activeFile) {
    return (
      <div className="flex-1 p-8 max-w-6xl mx-auto w-full">
        <div className="border border-red-200 bg-red-50 rounded-lg p-6 text-sm text-red-800">
          {error || 'No Python deliverable files found.'}
        </div>
      </div>
    );
  }

  const lines = activeFile.content.split('\n');

  return (
    <div className="flex-1 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] min-h-0">
      <aside
        aria-label="Python deliverable files"
        className="border-b md:border-b-0 md:border-r border-slate-200 bg-white p-4 space-y-3"
      >
        <div>
          <h2 className="text-xs font-semibold text-slate-900">Deliverable Package</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {files.length} files · Python + LangGraph
          </p>
        </div>

        <ul className="space-y-1">
          {files.map((file) => {
            const isSelected = file.name === activeFile.name;
            return (
              <li key={file.name}>
                <button
                  type="button"
                  onClick={() => setSelectedName(file.name)}
                  aria-current={isSelected ? 'page' : undefined}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{file.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <main className="flex flex-col min-w-0 min-h-0 bg-slate-50">
        <div className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-sm font-mono font-semibold text-slate-900 truncate">
              {activeFile.path}
            </h1>
            <p className="text-xs text-slate-500 tabular-nums">
              {lines.length} lines · {activeFile.language}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-green-700" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy File</span>
              </>
            )}
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full border-collapse font-mono text-xs">
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="select-none text-right pr-4 pl-3 py-0.5 text-slate-400 tabular-nums w-12 border-r border-slate-100">
                      {idx + 1}
                    </td>
                    <td className="pl-4 pr-6 py-0.5 text-slate-800 whitespace-pre">
                      {line || ' '}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
