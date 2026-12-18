import React from 'react';

interface MarkdownRendererProps {
  content: string;
  onCitationClick?: (index: number) => void;
}

function renderInline(
  text: string,
  onCitationClick?: (index: number) => void
): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d+\])/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code
          key={idx}
          className="font-mono text-xs bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    const citeMatch = token.match(/^\[(\d+)\]$/);
    if (citeMatch) {
      const citeNum = Number(citeMatch[1]);
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onCitationClick?.(citeNum)}
          aria-label={`Inspect source citation ${citeNum}`}
          className="font-mono text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline mx-0.5 cursor-pointer"
        >
          [{citeNum}]
        </button>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export function MarkdownRenderer({ content, onCitationClick }: MarkdownRendererProps) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={`list-${keyPrefix}`} className="space-y-1.5 my-2 pl-4 list-disc text-slate-700">
        {listItems.map((item, idx) => (
          <li key={idx} className="text-sm leading-relaxed">
            {renderInline(item, onCitationClick)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(index);
      return;
    }

    if (line.startsWith('### ') || line.startsWith('#### ')) {
      flushList(index);
      const headingText = line.replace(/^#{3,4}\s+/, '');
      elements.push(
        <h4 key={index} className="text-sm font-semibold text-slate-900 mt-3 mb-1.5">
          {headingText}
        </h4>
      );
      return;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      listItems.push(line.slice(2));
      return;
    }

    flushList(index);
    elements.push(
      <p key={index} className="text-sm leading-relaxed text-slate-700 my-1.5">
        {renderInline(line, onCitationClick)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-0.5">{elements}</div>;
}
