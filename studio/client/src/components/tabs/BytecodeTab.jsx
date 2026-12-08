import { useMemo, useState } from 'react';
import { parseAsm, mnemonicDistribution } from '../../lib/asm.js';
import { ASM_COSTS } from '../../lib/constants.js';
import Icon from '../Icon.jsx';
import { AsmLine, FAMILY_COLORS } from '../highlight.jsx';
import { EmptyState, Segmented, Stat } from '../ui.jsx';

function costPill(cost) {
  if (cost === null || cost === undefined) return 'bg-ink-700 text-fg-400';
  if (cost >= 3) return 'bg-syn-number/15 text-syn-number';
  if (cost === 2) return 'bg-syn-keyword/15 text-syn-keyword';
  return 'bg-ink-700 text-fg-300';
}

function Bars({ rows, metric }) {
  const max = Math.max(1, ...rows.map((r) => r[metric]));
  const total = rows.reduce((s, r) => s + r[metric], 0);
  return (
    <ul className="space-y-1.5" aria-label={`Instructions by mnemonic, ${metric}`}>
      {rows.map((r) => (
        <li key={r.mnemonic} className="grid grid-cols-[56px_1fr_64px] items-center gap-2 text-[12px]">
          <span className="truncate font-mono text-fg-300">{r.mnemonic}</span>
          <span className="h-3.5 overflow-hidden rounded-sm bg-ink-800">
            <span
              className="block h-full rounded-sm transition-[width] duration-500"
              style={{ width: `${(r[metric] / max) * 100}%`, background: FAMILY_COLORS[r.family] || FAMILY_COLORS.other, opacity: 0.85 }}
            />
          </span>
          <span className="text-right font-mono text-fg-400 tabular-nums">
            {r[metric]} <span className="text-fg-500">({((r[metric] / total) * 100).toFixed(0)}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function BytecodeTab({ stage }) {
  const [metric, setMetric] = useState('count');
  const parsed = useMemo(() => (stage?.exitCode === 0 ? parseAsm(stage.stdout) : null), [stage]);
  const dist = useMemo(() => (parsed ? mnemonicDistribution(parsed) : []), [parsed]);
  const families = useMemo(() => [...new Set(dist.map((d) => d.family))], [dist]);

  if (!stage) return <EmptyState icon="cpu" title="No bytecode yet">Compile to see the listing from <code>trace --asm</code>.</EmptyState>;
  if (stage.exitCode !== 0 || !parsed) {
    return (
      <EmptyState icon="alert" tone="bad" title="Bytecode was not generated">
        {stage.errors?.[0]?.message || stage.stderr || `exit code ${stage.exitCode}`}
      </EmptyState>
    );
  }

  const match = parsed.reportedCost === parsed.computedCost;
  const maxFnCost = Math.max(1, ...parsed.functions.map((f) => f.cost));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid grid-cols-2 gap-2 border-b border-ink-700 p-3 lg:grid-cols-4">
        <Stat label="Total cost" value={parsed.reportedCost ?? '—'} sub="cost line from --asm" accent />
        <Stat label="Instructions" value={parsed.instructionCount} sub="excluding labels" />
        <Stat label="Functions" value={parsed.functions.filter((f) => f.name !== '(startup)').length} sub="@name entries" />
        <Stat
          label="Cost check"
          value={match ? 'matches' : 'differs'}
          tone={match ? 'ok' : 'bad'}
          sub={`Σ table costs = ${parsed.computedCost}`}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto p-3">
          <div className="overflow-hidden rounded-lg border border-ink-700 bg-ink-900/50">
            <div className="grid grid-cols-[44px_1fr_56px] border-b border-ink-700 bg-ink-800/70 px-2 py-1.5 text-[11px] font-semibold tracking-wide text-fg-400 uppercase">
              <span className="text-right">#</span>
              <span className="pl-4">Instruction</span>
              <span className="text-right">Cost</span>
            </div>
            <ol className="code py-1">
              {(() => {
                let n = 0;
                return parsed.lines.map((l, i) => {
                  if (l.kind !== 'inst') {
                    const fnInfo = l.kind === 'function' ? parsed.functions.find((f) => f.name === l.name) : null;
                    return (
                      <li
                        key={i}
                        className={`grid grid-cols-[44px_1fr_auto] items-center px-2 ${
                          l.kind === 'function' ? 'mt-2 border-t border-ink-700 bg-syn-fn/[0.05] pt-1' : 'bg-syn-label/[0.04]'
                        }`}
                      >
                        <span />
                        <span>
                          <AsmLine line={l} />
                        </span>
                        {fnInfo ? (
                          <span className="font-mono text-[11px] text-fg-500">
                            {fnInfo.count} instr · cost {fnInfo.cost}
                          </span>
                        ) : (
                          <span className="text-[11px] text-fg-500">0</span>
                        )}
                      </li>
                    );
                  }
                  n += 1;
                  return (
                    <li key={i} className="grid grid-cols-[44px_1fr_56px] items-center px-2 hover:bg-ink-800/60">
                      <span className="text-right text-fg-500/70 select-none tabular-nums">{n}</span>
                      <span className="pl-4 whitespace-pre">
                        <AsmLine line={l} />
                      </span>
                      <span className="text-right">
                        <span className={`rounded px-1.5 py-px font-mono text-[11px] ${costPill(l.cost)}`}>{l.cost ?? '?'}</span>
                      </span>
                    </li>
                  );
                });
              })()}
            </ol>
            <div className="flex items-center justify-between border-t border-ink-700 bg-ink-800/70 px-3 py-1.5 font-mono text-[12px]">
              <span className="text-fg-400">cost</span>
              <span className="font-semibold text-accent">{parsed.reportedCost}</span>
            </div>
          </div>
          {parsed.notes.length ? (
            <ul className="mt-2 space-y-0.5 font-mono text-[11.5px] text-fg-500">
              {parsed.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <aside className="shrink-0 space-y-4 overflow-y-auto border-t border-ink-700 p-3 xl:w-[330px] xl:border-t-0 xl:border-l">
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="label-caps">Instruction mix</h3>
              <Segmented
                size="xs"
                value={metric}
                onChange={setMetric}
                options={[
                  { value: 'count', label: 'Count' },
                  { value: 'cost', label: 'Cost' },
                ]}
              />
            </div>
            <Bars rows={dist} metric={metric} />
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-fg-500">
              {families.map((f) => (
                <span key={f} className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm" style={{ background: FAMILY_COLORS[f] }} /> {f}
                </span>
              ))}
            </div>
          </section>
          <section>
            <h3 className="label-caps mb-1">Static cost by function</h3>
            <p className="mb-2 text-[11px] leading-snug text-fg-500">
              A visualisation of the listing, not of execution: each instruction counted once, loops not unrolled.
            </p>
            <ul className="space-y-1.5">
              {parsed.functions.map((f) => (
                <li key={f.name} className="text-[12px]">
                  <div className="flex justify-between font-mono">
                    <span className={f.name === '(startup)' ? 'text-fg-400' : 'text-syn-fn'}>
                      {f.name === '(startup)' ? 'globals + startup' : `@${f.name}`}
                    </span>
                    <span className="text-fg-400 tabular-nums">{f.cost}</span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-ink-800">
                    <div className="h-full rounded-full bg-accent/70" style={{ width: `${(f.cost / maxFnCost) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="label-caps mb-1.5">Cost table (VM_SPEC.md)</h3>
            <div className="grid grid-cols-3 gap-1 font-mono text-[11px]">
              {Object.entries(ASM_COSTS).map(([k, v]) => (
                <span key={k} className="flex justify-between rounded bg-ink-800 px-1.5 py-0.5">
                  <span className="text-fg-300">{k === 'cmp' ? 'cmp.*' : k}</span>
                  <span className="text-fg-500">{v}</span>
                </span>
              ))}
            </div>
            <p className="mt-1.5 flex items-start gap-1 text-[11px] text-fg-500">
              <Icon name="info" size={12} className="mt-px" />
              Costs are the table values; the total is computed after the optimizer, as <code>--asm</code> always optimizes first.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
