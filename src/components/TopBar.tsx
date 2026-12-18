import { Download } from 'lucide-react';

export type WorkspaceTab = 'workbench' | 'codebase' | 'writeup';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
}

export function TopBar({ activeTab, onTabChange }: TopBarProps) {
  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'workbench', label: 'Agent Workbench' },
    { id: 'codebase', label: 'Python Codebase' },
    { id: 'writeup', label: 'Design Write-Up' },
  ];

  return (
    <header className="border-b border-slate-200 bg-white shrink-0">
      <div className="h-12 md:h-14 px-4 lg:px-6 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#workbench"
          onClick={(e) => {
            e.preventDefault();
            onTabChange('workbench');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
        >
          ResearchGraph
        </a>

        {/* Zone 2 (Desktop): Concise single-line navigation links */}
        <nav aria-label="Primary sections" className="hidden md:flex items-center gap-6">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'border-blue-600 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action CTA */}
        <div className="shrink-0">
          <a
            href="/api/deliverables/zip"
            download="langgraph-research-assistant.zip"
            className="inline-flex items-center gap-2 px-3 md:px-4 py-1.5 md:py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Python (.zip)</span>
          </a>
        </div>
      </div>

      {/* Mobile navigation strip (<768px) */}
      <nav
        aria-label="Mobile sections"
        className="flex md:hidden items-center justify-around border-t border-slate-100 px-2"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2 px-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
