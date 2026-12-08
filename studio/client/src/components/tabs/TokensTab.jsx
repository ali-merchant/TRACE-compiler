import { useMemo, useState } from 'react';
import { parseTokens } from '../../lib/tokens.js';
import Icon from '../Icon.jsx';
import { EmptyState, TabToolbar } from '../ui.jsx';

export const CATEGORY_STYLE = {
  keyword: { label: 'keyword', cls: 'text-syn-keyword', dot: 'bg-syn-keyword' },
  type: { label: 'type', cls: 'text-syn-type', dot: 'bg-syn-type' },
  identifier: { label: 'identifier', cls: 'text-syn-ident', dot: 'bg-syn-ident' },
  number: { label: 'number', cls: 'text-syn-number', dot: 'bg-syn-number' },
  string: { label: 'char / text', cls: 'text-syn-string', dot: 'bg-syn-string' },
  boolean: { label: 'boolean', cls: 'text-syn-bool', dot: 'bg-syn-bool' },
  operator: { label: 'operator', cls: 'text-syn-op', dot: 'bg-syn-op' },
  punctuation: { label: 'punctuation', cls: 'text-syn-punct', dot: 'bg-syn-punct' },
  other: { label: 'other', cls: 'text-fg-300', dot: 'bg-fg-300' },
};

const MAX_ROWS = 4000;

export default function TokensTab({ stage, onJump }) {
  const [filter, setFilter] = useState('');
  const [hidden, setHidden] = useState(() => new Set());
  const tokens = useMemo(() => parseTokens(stage?.stdout || ''), [stage]);
  const counts = useMemo(() => {
    const c = {};
    for (const t of tokens) c[t.category] = (c[t.category] || 0) + 1;
    return c;
  }, [tokens]);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return tokens.filter((t) => {
      if (hidden.has(t.category)) return false;
      if (!q) return true;
      return (
        t.type.toLowerCase().includes(q) ||
        t.value.toLowerCase().includes(q) ||
        t.category.includes(q) ||
        `${t.line}:${t.col}` === q
      );
    });
  }, [tokens, filter, hidden]);

  if (!stage) return <EmptyState icon="tokens" title="No tokens yet">Compile to see the token stream from <code>trace --tokens</code>.</EmptyState>;

  const toggle = (cat) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabToolbar>
        <label className="relative">
          <Icon name="search" size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-500" />
          <input
            className="input w-56 pl-8"
            placeholder="Filter by type, value or line:col"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter tokens"
          />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          {Object.entries(CATEGORY_STYLE)
            .filter(([cat]) => counts[cat])
            .map(([cat, s]) => (
              <button
                key={cat}
                type="button"
                onClick={() => toggle(cat)}
                aria-pressed={!hidden.has(cat)}
                className={`flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11.5px] transition ${
                  hidden.has(cat) ? 'border-ink-700 text-fg-500 line-through opacity-60' : 'border-ink-600 bg-ink-800 text-fg-300 hover:border-ink-500'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                {s.label}
                <span className="font-mono text-fg-500">{counts[cat]}</span>
              </button>
            ))}
        </div>
        <span className="ml-auto text-[12px] text-fg-500">
          {rows.length === tokens.length ? `${tokens.length} tokens` : `${rows.length} of ${tokens.length} tokens`}
        </span>
      </TabToolbar>
      {stage.errors?.length ? (
        <div className="border-b border-bad/20 bg-bad/[0.06] px-3 py-1.5 text-[12px] text-bad">
          The lexer reported {stage.errors.length} error{stage.errors.length === 1 ? '' : 's'}. Bad lexemes do not become tokens; the
          rest of the stream is shown.
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-ink-850 text-left shadow-[0_1px_0_var(--color-ink-700)]">
            <tr className="text-fg-500">
              <th className="w-12 px-3 py-2 text-right font-medium">#</th>
              <th className="w-16 px-2 py-2 text-right font-medium">Line</th>
              <th className="w-14 px-2 py-2 text-right font-medium">Col</th>
              <th className="w-44 px-3 py-2 font-medium">Token type</th>
              <th className="px-3 py-2 font-medium">Value</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {rows.slice(0, MAX_ROWS).map((t) => {
              const s = CATEGORY_STYLE[t.category] || CATEGORY_STYLE.other;
              return (
                <tr
                  key={t.index}
                  onClick={() => onJump(t.line, t.col)}
                  className="cursor-pointer border-b border-ink-800/80 transition-colors hover:bg-ink-800"
                  title="Show in editor"
                >
                  <td className="px-3 py-1 text-right text-fg-500 tabular-nums">{t.index + 1}</td>
                  <td className="px-2 py-1 text-right text-fg-400 tabular-nums">{t.line}</td>
                  <td className="px-2 py-1 text-right text-fg-400 tabular-nums">{t.col}</td>
                  <td className="px-3 py-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                      <span className={`text-[11.5px] font-semibold ${s.cls}`}>{t.type}</span>
                    </span>
                  </td>
                  <td className={`px-3 py-1 ${s.cls}`}>{t.value}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length > MAX_ROWS ? (
          <div className="px-3 py-2 text-[12px] text-fg-500">Showing the first {MAX_ROWS} rows. Use the filter to narrow the list.</div>
        ) : null}
        {rows.length === 0 ? <div className="px-3 py-6 text-center text-[13px] text-fg-500">No tokens match the filter.</div> : null}
      </div>
    </div>
  );
}
