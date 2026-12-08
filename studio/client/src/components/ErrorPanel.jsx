import Icon from './Icon.jsx';
import { PhaseBadge, Spinner } from './ui.jsx';

export default function ErrorPanel({ result, loading, requestError, stale, onJump, cursor }) {
  const errors = result?.errors || [];
  return (
    <section aria-label="Diagnostics" className="flex min-h-0 flex-col">
      <header className="flex h-9 shrink-0 items-center gap-2 border-t border-ink-700 bg-ink-850 px-3">
        <span className="label-caps">Problems</span>
        {errors.length ? (
          <span className="rounded-full bg-bad/15 px-1.5 font-mono text-[10.5px] font-semibold text-bad">{errors.length}</span>
        ) : null}
        {stale && result ? (
          <span className="text-[11px] text-warn/90" title="The source changed after the last compile">
            · edited since last run
          </span>
        ) : null}
        <span className="ml-auto font-mono text-[11px] text-fg-500">
          {cursor ? `Ln ${cursor.line}, Col ${cursor.col}` : null}
        </span>
      </header>
      <div className="max-h-40 min-h-[44px] overflow-y-auto bg-ink-900/60">
        {requestError ? (
          <div className="flex items-start gap-2 px-3 py-2.5 text-[13px] text-bad">
            <Icon name="alert" size={15} className="mt-0.5" />
            <span>{requestError}</span>
          </div>
        ) : loading && !result ? (
          <div className="flex items-center gap-2 px-3 py-3 text-[13px] text-fg-400">
            <Spinner /> Compiling…
          </div>
        ) : !result ? (
          <div className="px-3 py-3 text-[13px] text-fg-500">
            Press <span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> to compile and run.
          </div>
        ) : errors.length === 0 ? (
          <div className="flex items-center gap-2 px-3 py-3 text-[13px] text-fg-400">
            <Icon name="check" size={14} strokeWidth={2.4} className="text-ok" />
            No diagnostics. Every phase that ran succeeded.
          </div>
        ) : (
          <ul>
            {errors.map((e, i) => (
              <li key={`${e.line}:${e.col}:${i}`}>
                <button
                  type="button"
                  onClick={() => onJump(e.line, e.col)}
                  className="group flex w-full items-start gap-2.5 border-b border-ink-800 px-3 py-2 text-left transition-colors hover:bg-ink-800"
                >
                  <Icon name="x" size={14} strokeWidth={2.4} className="mt-[3px] text-bad" />
                  <span className="min-w-0 flex-1">
                    <span className="text-[13px] text-fg-100">{e.message}</span>
                    <span className="ml-2 font-mono text-[11px] text-fg-500 group-hover:text-accent">
                      main.lang:{e.line}:{e.col}
                    </span>
                  </span>
                  <PhaseBadge phase={e.phase} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
