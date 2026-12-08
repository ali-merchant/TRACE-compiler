import { useEffect, useMemo, useState } from 'react';
import { parseOpt, describeSummary } from '../../lib/opt.js';
import Icon from '../Icon.jsx';
import DiffView, { DiffLegend } from '../DiffView.jsx';
import { EmptyState, Segmented, Stat, TabToolbar } from '../ui.jsx';

// One-line descriptions, summarised from docs/OPTIMIZER_SPEC.md.
export const PASS_INFO = {
  'basic blocks': 'No rewrite. The optimizer builds no control-flow graph; this heading prints the incoming list twice.',
  'constant folding': 'A bin or un whose operands are all literals becomes a copy of the computed value.',
  'constant propagation': 'A name assigned exactly once, by a copy of a literal, is replaced by that literal in later uses.',
  'copy propagation': 'Inside a straight-line span, uses of x after `x = y` are rewritten to use y.',
  'common subexpressions': 'Inside a span, a repeated bin with the same operator and operands becomes a copy of the first result.',
  'dead code': 'Deletes computations into temporaries that are never read, and user copies overwritten before any read.',
  'loop-invariant code': 'A bin or un whose operands do not change inside a loop is moved before the loop header (at most 8 moves).',
  peephole: 'Deletes `x = x` and rewrites `y + 0`, `y - 0` and `y * 1` into copies.',
};

export default function OptimizerTab({ stage }) {
  const parsed = useMemo(() => (stage?.exitCode === 0 ? parseOpt(stage.stdout) : null), [stage]);
  const passes = parsed?.passes || [];
  const [index, setIndex] = useState(1);
  const [mode, setMode] = useState('split');
  const [fold, setFold] = useState(true);

  useEffect(() => {
    // Open on the first pass that changed something.
    const first = passes.findIndex((p) => !p.isNull && p.summary.total > 0);
    setIndex(first >= 0 ? first : Math.min(1, passes.length - 1));
  }, [parsed]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!stage) return <EmptyState icon="zap" title="No optimizer output yet">Compile to step through the passes of <code>trace --opt</code>.</EmptyState>;
  if (stage.exitCode !== 0 || !passes.length) {
    return (
      <EmptyState icon="alert" tone="bad" title="The optimizer did not run">
        {stage.errors?.[0]?.message || stage.stderr || 'No pass output was printed.'}
      </EmptyState>
    );
  }

  const pass = passes[Math.max(0, Math.min(index, passes.length - 1))];
  const realPasses = passes.filter((p) => !p.isNull);
  const changedPasses = realPasses.filter((p) => p.summary.total > 0).length;
  const delta = parsed.countFinal - parsed.countInitial;
  const stepIndex = realPasses.indexOf(pass);
  const go = (d) => setIndex((i) => Math.max(0, Math.min(passes.length - 1, i + d)));

  return (
    <div
      className="flex h-full min-h-0 flex-col outline-none"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target.closest('input,textarea')) return;
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
      }}
    >
      <div className="grid grid-cols-2 gap-2 border-b border-ink-700 p-3 sm:grid-cols-4">
        <Stat label="TAC before" value={parsed.countInitial} sub="instructions in" />
        <Stat label="TAC after" value={parsed.countFinal} sub="instructions out" accent />
        <Stat
          label="Change"
          value={`${delta > 0 ? '+' : ''}${delta}`}
          sub={parsed.countInitial ? `${((delta / parsed.countInitial) * 100).toFixed(1)}%` : ''}
          tone={delta < 0 ? 'ok' : undefined}
        />
        <Stat label="Passes with effect" value={`${changedPasses} / ${realPasses.length}`} sub="rewrote something" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <ol className="flex shrink-0 gap-1 overflow-x-auto border-b border-ink-700 p-2 md:w-60 md:flex-col md:overflow-y-auto md:border-r md:border-b-0">
          {passes.map((p, i) => {
            const active = i === index;
            const n = p.summary.total;
            return (
              <li key={p.name} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                    active ? 'border-accent/40 bg-accent/10' : 'border-transparent hover:bg-ink-800'
                  } ${p.isNull ? 'opacity-60' : ''}`}
                >
                  <span
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono text-[10px] ${
                      active ? 'bg-accent text-ink-950' : 'bg-ink-700 text-fg-400'
                    }`}
                  >
                    {p.isNull ? '·' : realPasses.indexOf(p) + 1}
                  </span>
                  <span className={`text-[12.5px] whitespace-nowrap ${active ? 'text-fg-100' : 'text-fg-300'}`}>{p.name}</span>
                  <span
                    className={`ml-auto rounded-full px-1.5 font-mono text-[10.5px] ${
                      p.isNull ? 'text-fg-500' : n ? 'bg-warn/15 text-warn' : 'text-fg-500'
                    }`}
                  >
                    {p.isNull ? 'no-op' : n ? `${n}` : '0'}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <TabToolbar>
            <button type="button" className="btn !h-7 !px-2" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous pass">
              <Icon name="chevronLeft" size={14} />
            </button>
            <button
              type="button"
              className="btn !h-7 !px-2"
              onClick={() => go(1)}
              disabled={index === passes.length - 1}
              aria-label="Next pass"
            >
              <Icon name="chevronRight" size={14} />
            </button>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-fg-100">
                {pass.isNull ? 'Basic blocks (not a pass)' : `Pass ${stepIndex + 1} of ${realPasses.length}: ${pass.name}`}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-fg-400">
                <input type="checkbox" checked={fold} onChange={(e) => setFold(e.target.checked)} className="accent-[var(--color-accent)]" />
                Fold unchanged
              </label>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'split', label: 'Side by side' },
                  { value: 'unified', label: 'Unified' },
                ]}
              />
            </div>
          </TabToolbar>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            <div className="mb-3 rounded-lg border border-ink-700 bg-ink-800/50 px-3 py-2">
              <div className={`text-[13px] font-medium ${pass.summary.total ? 'text-warn' : 'text-fg-300'}`}>
                {pass.isNull ? 'The basic-blocks heading prints the same list twice.' : `${capitalise(describeSummary(pass.name, pass.summary))}.`}
                <span className="ml-2 font-mono text-[12px] text-fg-500">
                  {pass.countBefore} → {pass.countAfter} instructions
                </span>
              </div>
              <div className="mt-0.5 text-[12px] leading-relaxed text-fg-400">{PASS_INFO[pass.name]}</div>
            </div>
            <div className="mb-2 flex items-center justify-between">
              <DiffLegend />
              <span className="text-[11px] text-fg-500">← → to step</span>
            </div>
            <DiffView diff={pass.diff} mode={mode} fold={fold} leftTitle={`Before ${pass.name}`} rightTitle={`After ${pass.name}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

function capitalise(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
