import { useMemo, useState } from 'react';
import { parseOpt, diffLines } from '../../lib/opt.js';
import { parseTac, countInstructions, estimateProgramCost } from '../../lib/tac.js';
import { parseAsm } from '../../lib/asm.js';
import Icon from '../Icon.jsx';
import DiffView, { DiffLegend } from '../DiffView.jsx';
import { EmptyState, Segmented } from '../ui.jsx';

function pct(before, after) {
  if (!before) return '';
  const p = ((after - before) / before) * 100;
  return `${p > 0 ? '+' : ''}${p.toFixed(1)}%`;
}

function MetricCard({ title, before, after, beforeLabel, afterLabel, note, estimated }) {
  const delta = after - before;
  const max = Math.max(before, after, 1);
  return (
    <div className="panel p-3">
      <div className="flex items-center justify-between">
        <div className="label-caps">{title}</div>
        {delta !== 0 ? (
          <span className={`rounded-full px-2 py-px font-mono text-[11px] ${delta < 0 ? 'bg-ok/15 text-ok' : 'bg-bad/15 text-bad'}`}>
            {delta > 0 ? '+' : ''}
            {delta} ({pct(before, after)})
          </span>
        ) : (
          <span className="rounded-full bg-ink-700 px-2 py-px font-mono text-[11px] text-fg-400">no change</span>
        )}
      </div>
      <div className="mt-3 space-y-2">
        <div>
          <div className="mb-0.5 flex justify-between text-[12px]">
            <span className="text-fg-400">
              {beforeLabel}
              {estimated ? <span className="ml-1 rounded bg-warn/15 px-1 text-[10px] font-semibold text-warn uppercase">estimate</span> : null}
            </span>
            <span className="font-mono text-fg-200 tabular-nums">{before}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-800">
            <div
              className={`h-full rounded-full ${estimated ? '' : 'bg-fg-500'}`}
              style={{
                width: `${(before / max) * 100}%`,
                background: estimated ? 'repeating-linear-gradient(45deg, #6b778b 0 4px, #3a4558 4px 8px)' : undefined,
              }}
            />
          </div>
        </div>
        <div>
          <div className="mb-0.5 flex justify-between text-[12px]">
            <span className="text-fg-400">{afterLabel}</span>
            <span className="font-mono font-semibold text-accent tabular-nums">{after}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-800">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(after / max) * 100}%` }} />
          </div>
        </div>
      </div>
      {note ? <div className="mt-2 text-[11.5px] leading-snug text-fg-500">{note}</div> : null}
    </div>
  );
}

export default function CompareTab({ result }) {
  const [mode, setMode] = useState('split');
  const [fold, setFold] = useState(true);
  const tacStage = result?.stages?.tac;
  const optStage = result?.stages?.opt;
  const asmStage = result?.stages?.asm;

  const data = useMemo(() => {
    if (tacStage?.exitCode !== 0 || optStage?.exitCode !== 0) return null;
    const opt = parseOpt(optStage.stdout);
    const before = tacStage.stdout.replace(/\r/g, '').split('\n').filter((l) => l.trim());
    const after = opt.final;
    const unoptLines = parseTac(before.join('\n'));
    const optLines = parseTac(after.join('\n'));
    const asm = asmStage?.exitCode === 0 ? parseAsm(asmStage.stdout) : null;
    const estOpt = estimateProgramCost(optLines);
    const estUnopt = estimateProgramCost(unoptLines);
    const validated = Boolean(asm && estOpt && estUnopt && estOpt.cost === asm.reportedCost && estOpt.count === asm.instructionCount);
    return {
      opt,
      diff: diffLines(before, after),
      tacBefore: countInstructions(unoptLines),
      tacAfter: countInstructions(optLines),
      asm,
      estOpt,
      estUnopt,
      validated,
    };
  }, [tacStage, optStage, asmStage]);

  if (!result) return <EmptyState icon="compare" title="Nothing to compare yet">Compile to compare unoptimized and optimized code.</EmptyState>;
  if (!data) {
    return (
      <EmptyState icon="alert" tone="warn" title="The optimizer did not run">
        Comparison needs both <code>--tac</code> and <code>--opt</code> to succeed. The pipeline stopped at the{' '}
        {result.phases.find((p) => p.status === 'fail')?.name || 'an earlier'} phase.
      </EmptyState>
    );
  }

  const passDeltas = data.opt.passes
    .filter((p) => !p.isNull)
    .map((p) => ({ name: p.name, delta: p.countAfter - p.countBefore, changes: p.summary.total }));
  const maxAbs = Math.max(1, ...passDeltas.map((p) => Math.abs(p.delta)));

  return (
    <div className="h-full overflow-auto p-3">
      <div className="grid gap-3 lg:grid-cols-3">
        <MetricCard
          title="TAC instructions"
          before={data.tacBefore}
          after={data.tacAfter}
          beforeLabel="as generated (--tac)"
          afterLabel="after the 7 passes (--opt)"
          note="Labels are not counted."
        />
        {data.validated ? (
          <MetricCard
            title="Bytecode cost"
            before={data.estUnopt.cost}
            after={data.asm.reportedCost}
            beforeLabel="unoptimized"
            afterLabel="actual --asm cost"
            estimated
            note={
              <>
                <code>--asm</code> always optimizes first, so the compiler never prints an unoptimized cost. The estimate applies the
                code-generation rules of VM_SPEC.md to the unoptimized TAC. The same estimator gives{' '}
                <span className="text-ok">{data.estOpt.cost}</span> for the optimized TAC, which matches the real cost.
              </>
            }
          />
        ) : (
          <div className="panel p-3">
            <div className="label-caps">Bytecode cost</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-accent">{data.asm?.reportedCost ?? '—'}</div>
            <div className="mt-1 text-[12px] text-fg-400">actual <code>--asm</code> cost (after optimization)</div>
            <div className="mt-2 text-[11.5px] leading-snug text-fg-500">
              No unoptimized estimate is shown: for this program the estimator did not reproduce the compiler's cost exactly, so it is not
              trusted.
            </div>
          </div>
        )}
        <div className="panel p-3">
          <div className="label-caps mb-2">Instructions removed per pass</div>
          <ul className="space-y-1.5">
            {passDeltas.map((p) => (
              <li key={p.name} className="grid grid-cols-[1fr_90px_36px] items-center gap-2 text-[12px]">
                <span className={`truncate ${p.changes ? 'text-fg-200' : 'text-fg-500'}`}>{p.name}</span>
                <span className="h-2 overflow-hidden rounded-full bg-ink-800">
                  <span
                    className={`block h-full rounded-full ${p.delta < 0 ? 'bg-ok/70' : p.delta > 0 ? 'bg-bad/70' : ''}`}
                    style={{ width: `${(Math.abs(p.delta) / maxAbs) * 100}%` }}
                  />
                </span>
                <span className="text-right font-mono text-fg-400 tabular-nums">
                  {p.delta === 0 ? (p.changes ? '±0' : '0') : p.delta > 0 ? `+${p.delta}` : p.delta}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-fg-500">±0 means the pass rewrote instructions without removing any.</p>
        </div>
      </div>

      <div className="mt-4 mb-2 flex flex-wrap items-center gap-3">
        <h3 className="text-[13px] font-semibold text-fg-100">Unoptimized vs optimized TAC</h3>
        <DiffLegend />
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
      </div>
      <DiffView diff={data.diff} mode={mode} fold={fold} leftTitle="trace --tac" rightTitle="after optimizer (--opt)" />
      <p className="mt-2 flex items-start gap-1.5 text-[11.5px] text-fg-500">
        <Icon name="info" size={13} className="mt-px" />
        Both sides come straight from the compiler: the left is <code>--tac</code>, the right is the last list printed by <code>--opt</code>.
      </p>
    </div>
  );
}
