import { useMemo, useState } from 'react';
import { parseTac, groupTacByFunction, functionNamesFromSource, countInstructions } from '../../lib/tac.js';
import { parseOpt } from '../../lib/opt.js';
import Icon from '../Icon.jsx';
import { TacLine } from '../highlight.jsx';
import { EmptyState, Segmented, TabToolbar } from '../ui.jsx';

export default function TacTab({ tacStage, optStage, source }) {
  const [which, setWhich] = useState('unopt');
  const [collapsed, setCollapsed] = useState(() => new Set());

  const fnOrder = useMemo(() => functionNamesFromSource(source), [source]);
  const optimized = useMemo(() => (optStage?.exitCode === 0 ? parseOpt(optStage.stdout).final.join('\n') : null), [optStage]);
  const text = which === 'opt' ? optimized : tacStage?.exitCode === 0 ? tacStage.stdout : null;
  const lines = useMemo(() => parseTac(text || ''), [text]);
  const groups = useMemo(() => groupTacByFunction(lines, fnOrder), [lines, fnOrder]);

  if (!tacStage) return <EmptyState icon="list" title="No three-address code yet">Compile to see the output of <code>trace --tac</code>.</EmptyState>;
  if (tacStage.exitCode !== 0) {
    const e = tacStage.errors?.[0];
    return (
      <EmptyState icon="alert" tone="bad" title={e?.phase === 'semantic' ? 'Semantic analysis rejected this program' : 'TAC generation did not run'}>
        {e ? `${e.phase} error at ${e.line}:${e.col}: ${e.message}` : tacStage.stderr || `exit code ${tacStage.exitCode}`}
        {tacStage.errors?.length > 1 ? ` (+${tacStage.errors.length - 1} more in Problems)` : ''}
      </EmptyState>
    );
  }

  const toggle = (name) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabToolbar>
        <Segmented
          value={which}
          onChange={setWhich}
          options={[
            { value: 'unopt', label: 'As generated', title: 'trace --tac' },
            { value: 'opt', label: 'After optimizer', title: 'the last list printed by trace --opt' },
          ]}
        />
        <span className="text-[12px] text-fg-500">
          {which === 'opt' ? (optimized === null ? 'optimizer output unavailable' : 'final list from --opt') : 'trace --tac'}
        </span>
        <span className="ml-auto text-[12px] text-fg-500">
          {countInstructions(lines)} instructions · {groups.length} section{groups.length === 1 ? '' : 's'}
        </span>
      </TabToolbar>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {which === 'opt' && optimized === null ? (
          <EmptyState icon="alert" title="The optimizer did not produce output" />
        ) : (
          <div className="space-y-3">
            {groups.map((g) => {
              const isCollapsed = collapsed.has(g.name);
              return (
                <section key={g.name} className="overflow-hidden rounded-lg border border-ink-700 bg-ink-900/50">
                  <button
                    type="button"
                    onClick={() => toggle(g.name)}
                    className="flex w-full items-center gap-2 border-b border-ink-700 bg-ink-800/70 px-3 py-1.5 text-left hover:bg-ink-800"
                  >
                    <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={13} className="text-fg-500" />
                    {g.name === 'g' ? (
                      <span className="font-mono text-[12.5px] font-semibold text-fg-300">global initializers</span>
                    ) : (
                      <span className="font-mono text-[12.5px] font-semibold">
                        <span className="text-syn-keyword">fn </span>
                        <span className="text-syn-fn">{g.name}</span>
                      </span>
                    )}
                    <span className="ml-auto text-[11px] text-fg-500">{countInstructions(g.lines)} instr.</span>
                  </button>
                  {!isCollapsed ? (
                    <ol className="code py-1">
                      {g.lines.map((l) => {
                        const isLabel = l.inst.kind === 'label';
                        return (
                          <li key={l.n} className={`flex gap-3 px-3 hover:bg-ink-800/60 ${isLabel ? 'mt-1 bg-syn-label/[0.04]' : ''}`}>
                            <span className="w-8 shrink-0 text-right text-fg-500/70 select-none tabular-nums">{l.n}</span>
                            <span className={`whitespace-pre ${isLabel ? '' : 'pl-4'}`}>
                              <TacLine text={l.text} />
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-[11.5px] leading-relaxed text-fg-500">
          <code>tac_print</code> does not print the <code>@function</code> labels, so the sections are inferred from the qualified names
          (<code>main.t0</code>, <code>fact.n</code>) and the order of <code>fn</code> declarations in the source.
        </p>
      </div>
    </div>
  );
}
