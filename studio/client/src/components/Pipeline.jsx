import Icon from './Icon.jsx';
import { PhaseBadge, StatusIcon, formatMs } from './ui.jsx';

const DEFAULT_PHASES = [
  { id: 'lexer', name: 'Lexer', stage: 'tokens' },
  { id: 'parser', name: 'Parser', stage: 'ast' },
  { id: 'semantic', name: 'Semantic', stage: 'tac' },
  { id: 'tac', name: 'TAC', stage: 'tac' },
  { id: 'optimizer', name: 'Optimizer', stage: 'opt' },
  { id: 'bytecode', name: 'Bytecode', stage: 'asm' },
  { id: 'vm', name: 'VM', stage: 'run' },
];

const PHASE_TAB = { lexer: 'tokens', parser: 'ast', semantic: 'tac', tac: 'tac', optimizer: 'opt', bytecode: 'asm', vm: 'run' };
const SUBTITLE = {
  lexer: 'tokens',
  parser: 'syntax tree',
  semantic: 'types & scopes',
  tac: 'three-address',
  optimizer: '7 passes',
  bytecode: 'register code',
  vm: 'execution',
};

export default function Pipeline({ result, loading, onSelectTab, activeTab }) {
  const phases = result?.phases || DEFAULT_PHASES.map((p) => ({ ...p, status: 'idle', durationMs: null }));

  return (
    <nav aria-label="Compiler pipeline" className="relative overflow-x-auto">
      <ol className="flex min-w-max items-stretch gap-0 px-1">
        {phases.map((p, i) => {
          const status = loading ? 'running' : p.status;
          const prevPassed = i > 0 && !loading && phases[i - 1].status === 'pass';
          const tab = PHASE_TAB[p.id];
          const isActive = activeTab === tab;
          const shared = p.sharedWith === 'tac';
          const ring =
            status === 'pass'
              ? 'border-ok/40 bg-ok/10'
              : status === 'fail'
                ? 'border-bad/60 bg-bad/15 shadow-[0_0_0_3px_rgba(248,113,113,0.12)]'
                : status === 'running'
                  ? 'border-accent/50 bg-accent/10'
                  : 'border-dashed border-ink-500 bg-ink-800';
          return (
            <li key={p.id} className="flex items-center">
              {i > 0 ? (
                <div
                  aria-hidden
                  className={`mx-1 h-px w-5 transition-colors duration-500 sm:w-7 xl:w-10 ${
                    prevPassed && status === 'pass' ? 'bg-ok/50' : prevPassed && status === 'fail' ? 'bg-bad/50' : 'bg-ink-600'
                  }`}
                />
              ) : null}
              <button
                type="button"
                onClick={() => onSelectTab(tab)}
                title={
                  p.status === 'fail'
                    ? `${p.name} failed: ${p.message || ''}`
                    : shared
                      ? `${p.name}: time is the whole \`trace --tac\` process, which runs semantic analysis and TAC generation together`
                      : p.durationMs != null
                        ? `${p.name}: wall-clock time of the \`trace --${p.stage}\` process`
                        : p.name
                }
                className={`group flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition-all hover:border-ink-500 ${
                  isActive ? 'border-ink-500 bg-ink-750' : 'border-transparent'
                } ${status === 'skipped' ? 'opacity-55' : ''}`}
              >
                <span className={`grid h-7 w-7 place-items-center rounded-full border ${ring} ${status === 'running' ? 'animate-pulse-soft' : ''}`}>
                  {status === 'idle' ? (
                    <span className="font-mono text-[11px] text-fg-500">{i + 1}</span>
                  ) : (
                    <StatusIcon status={status} size={13} />
                  )}
                </span>
                <span className="flex flex-col leading-tight">
                  <span
                    className={`text-[12.5px] font-semibold ${
                      status === 'fail' ? 'text-bad' : status === 'pass' ? 'text-fg-100' : 'text-fg-300'
                    }`}
                  >
                    {p.name}
                  </span>
                  <span className="text-[10.5px] text-fg-500">
                    {status === 'running'
                      ? 'running…'
                      : status === 'skipped'
                        ? 'skipped'
                        : status === 'fail'
                          ? p.error
                            ? `${p.error.phase} · ${p.error.line}:${p.error.col}`
                            : 'failed'
                          : p.durationMs != null
                            ? `${formatMs(p.durationMs)}${shared ? ' · shared' : ''}`
                            : SUBTITLE[p.id]}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {result && !loading && result.failedPhase ? <FailureBanner result={result} /> : null}
    </nav>
  );
}

function FailureBanner({ result }) {
  const p = result.phases.find((x) => x.id === result.failedPhase);
  if (!p) return null;
  const skipped = result.phases.filter((x) => x.status === 'skipped').length;
  return (
    <div className="mx-1 mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-bad/25 bg-bad/[0.07] px-3 py-1.5 text-[12.5px] animate-fade-in">
      <Icon name="alert" size={14} className="text-bad" />
      <span className="font-semibold text-bad">{p.name} phase failed</span>
      {p.error ? <PhaseBadge phase={p.error.phase} /> : null}
      <span className="min-w-0 truncate text-fg-300">{p.message}</span>
      {skipped ? <span className="ml-auto text-fg-500">{skipped} later phase{skipped === 1 ? '' : 's'} skipped</span> : null}
    </div>
  );
}
