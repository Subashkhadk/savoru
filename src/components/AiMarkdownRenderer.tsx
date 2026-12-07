import React, { useState } from 'react';
import { Copy, Check, ExternalLink } from 'lucide-react';
import type { AiChatSource } from '../services/api';

interface AiMarkdownRendererProps {
  text: string;
  sources?: AiChatSource[];
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      dir="ltr"
      className="my-2.5 rounded-xl overflow-hidden border border-gray-800 bg-[#0d141c] text-gray-100 shadow-xs text-left"
    >
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#16202c] border-b border-gray-800 text-[11px] font-mono text-gray-300">
        <span className="uppercase tracking-wider font-semibold text-amber-300">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-gray-200 transition text-[11px] font-sans"
        >
          {copied ? (
            <>
              <Check size={11} className="text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy size={11} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  // Supports inline code `...`, links [label](https://...), bold **...**, italic *...*, strike ~~...~~
  const tokenRegex =
    /(`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*)/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    keyIdx += 1;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={keyIdx}
          dir="ltr"
          className="px-1.5 py-0.5 mx-0.5 rounded bg-gray-100 text-[#17382f] font-mono text-[0.85em] border border-gray-200/80"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
      if (linkMatch) {
        nodes.push(
          <a
            key={keyIdx}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-700 hover:text-amber-900 underline underline-offset-2 font-medium inline-flex items-center gap-0.5"
          >
            <span>{linkMatch[1]}</span>
            <ExternalLink size={11} className="inline flex-shrink-0" />
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={keyIdx} className="font-bold text-gray-950">
          {renderInline(token.slice(2, -2))}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={keyIdx} className="line-through text-gray-500">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={keyIdx} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes;
}

function isTableDivider(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|');
  return cells.length >= 2 && cells.every((c) => /^\s*:?-{2,}:?\s*$/.test(c));
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function renderMarkdownBlocks(segment: string, keyPrefix: string): React.ReactNode[] {
  const lines = segment.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`${keyPrefix}-hr-${i}`} className="my-2.5 border-gray-200" />);
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const sizeCls =
        level === 1
          ? 'text-base font-extrabold text-gray-950 mt-2'
          : level === 2
            ? 'text-[15px] font-bold text-gray-900 mt-2'
            : 'text-sm font-bold text-gray-900 mt-1.5';
      blocks.push(
        <div key={`${keyPrefix}-h-${i}`} dir="auto" className={sizeCls}>
          {renderInline(content)}
        </div>
      );
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2; // skip header & divider
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('```')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`${keyPrefix}-tbl-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-gray-200 bg-white"
        >
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#17382f]/5 border-b border-gray-200">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    dir="auto"
                    className="px-3 py-2 font-bold text-gray-900 text-start whitespace-nowrap"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-gray-50/70">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} dir="auto" className="px-3 py-2 text-gray-700 align-top">
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`${keyPrefix}-bq-${i}`}
          dir="auto"
          className="my-1.5 border-s-3 border-amber-500 ps-3 py-1 bg-amber-50/50 rounded-e-lg text-gray-700 italic"
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // Bullet list
    if (/^([•\-*]|\u2022)\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^([•\-*]|\u2022)\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([•\-*]|\u2022)\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`${keyPrefix}-ul-${i}`} className="space-y-1.5 my-1">
          {items.map((item, idx) => (
            <li key={idx} dir="auto" className="flex items-start gap-2 ps-1">
              <span className="text-amber-600 font-bold flex-shrink-0 leading-relaxed">•</span>
              <span className="flex-1 min-w-0 leading-relaxed">{renderInline(item)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: Array<{ num: string; body: string }> = [];
      while (i < lines.length) {
        const m = /^(\d+)[.)]\s+(.+)$/.exec(lines[i].trim());
        if (!m) break;
        items.push({ num: m[1], body: m[2] });
        i += 1;
      }
      blocks.push(
        <ol key={`${keyPrefix}-ol-${i}`} className="space-y-1.5 my-1">
          {items.map((item, idx) => (
            <li key={idx} dir="auto" className="flex items-start gap-2 ps-1">
              <span className="text-[#17382f] font-bold flex-shrink-0 min-w-[1.25rem]">
                {item.num}.
              </span>
              <span className="flex-1 min-w-0 leading-relaxed">{renderInline(item.body)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph (consume consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s|[•\-*]\s|\u2022\s|\d+[.)]\s|>\s?|(-{3,}|\*{3,}|_{3,})$)/.test(
        lines[i].trim()
      ) &&
      !(
        lines[i].trim().includes('|') &&
        i + 1 < lines.length &&
        isTableDivider(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p key={`${keyPrefix}-p-${i}`} dir="auto" className="leading-relaxed whitespace-pre-wrap">
        {renderInline(paraLines.join('\n'))}
      </p>
    );
  }

  return blocks;
}

export const AiMarkdownRenderer: React.FC<AiMarkdownRendererProps> = ({ text, sources }) => {
  // Split into fenced code blocks and standard markdown segments
  const parts: Array<{ type: 'text' | 'code'; content: string; lang?: string }> = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }
    parts.push({
      type: 'code',
      lang: match[1] || 'code',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return (
    <div className="space-y-2 text-sm text-gray-800 break-words">
      {parts.map((part, idx) =>
        part.type === 'code' ? (
          <CodeBlock key={`code-${idx}`} language={part.lang || 'code'} code={part.content} />
        ) : (
          <React.Fragment key={`txt-${idx}`}>
            {renderMarkdownBlocks(part.content, `seg-${idx}`)}
          </React.Fragment>
        )
      )}

      {sources && sources.length > 0 && (
        <div dir="auto" className="pt-2 mt-2 border-t border-gray-100">
          <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
            Sources
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sources.map((src, idx) => (
              <a
                key={`${src.url}-${idx}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-50 hover:bg-amber-50 border border-gray-200 hover:border-amber-300 text-[11px] text-gray-700 hover:text-amber-900 transition max-w-[240px]"
              >
                <span className="truncate">{src.title}</span>
                <ExternalLink size={10} className="flex-shrink-0 text-gray-400" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AiMarkdownRenderer;
