import Icon from '../Icon.jsx';
import { EmptyState, Spinner, formatMs } from '../ui.jsx';

function countReads(source) {
  const s = (source || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  return (s.match(/\bread\b/g) || []).length;
}

export default function RunTab({ result, stdin, onStdinChange, onRun, loading, source, example, exampleUnchanged }) {
  const stage = result?.stages?.run;
  const reads = countReads(source);
  const stoppedAt = result && !stage ? result.phases.find((p) => p.status === 'fail') : null;
  const expected = exampleUnchanged ? example?.expectedOutput : null;
  const outputMatches = stage && expected != null ? stage.stdout === expected : null;
  const outLines = stage?.stdout ? stage.stdout.replace(/\n$/, '').split('\n') : [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3 lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-ink-700 bg-ink-950 shadow-inner">
        <div className="flex items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 py-2">
          <Icon name="terminal" size={14} className="text-fg-400" />
          <span className="font-mono text-[12px] text-fg-400">trace --run main.lang</span>
          {stage ? (
            <span
              className={`ml-auto rounded-md px-1.5 py-px font-mono text-[11px] ${
                stage.exitCode === 0 ? 'bg-ok/15 text-ok' : 'bg-bad/15 text-bad'
              }`}
            >
              exit {stage.exitCode ?? stage.signal ?? '?'}
            </span>
          ) : null}
        </div>
        <div className="min-h-[160px] flex-1 overflow-auto p-3 font-mono text-[13px] leading-relaxed" aria-live="polite">
          {loading ? (
            <div className="flex items-center gap-2 text-fg-400">
              <Spinner /> running…
            </div>
          ) : !result ? (
            <div className="text-fg-500">
              Press <span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> or <b>Run</b> to compile and execute.
            </div>
          ) : stoppedAt ? (
            <div className="text-fg-400">
              <div className="text-warn">The program did not run.</div>
              <div className="mt-1 text-fg-500">
                The pipeline stopped at the {stoppedAt.name} phase, so the VM phase was skipped.
              </div>
            </div>
          ) : (
            <>
              <div className="mb-1 text-fg-500">
                <span className="text-accent">$</span> trace --run main.lang
                {stdin ? <span className="text-fg-500"> &lt; stdin</span> : null}
              </div>
              {outLines.length === 0 && !stage.stderr ? <div className="text-fg-500 italic">(no output)</div> : null}
              {outLines.map((l, i) => (
                <div key={i} className="flex gap-3">
                  <span className="w-6 shrink-0 text-right text-fg-500/50 select-none">{i + 1}</span>
                  <span className="break-all whitespace-pre-wrap text-fg-100">{l}</span>
                </div>
              ))}
              {stage.stderr
                ? stage.stderr
                    .trim()
                    .split('\n')
                    .map((l, i) => (
                      <div key={`e${i}`} className="mt-1 break-all whitespace-pre-wrap text-bad">
                        {l}
                      </div>
                    ))
                : null}
              {stage.timedOut ? (
                <div className="mt-2 text-warn">Stopped: the program ran longer than the server time limit.</div>
              ) : null}
              {stage.truncated ? <div className="mt-2 text-warn">Stopped: the program printed more than the output limit.</div> : null}
            </>
          )}
        </div>
        {stage ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-800 bg-ink-900 px-3 py-1.5 text-[11.5px] text-fg-500">
            <span className="flex items-center gap-1">
              <Icon name="clock" size={12} /> {formatMs(stage.durationMs)}
            </span>
            <span>{outLines.length} line{outLines.length === 1 ? '' : 's'} of output</span>
            {outputMatches !== null ? (
              <span className={`ml-auto flex items-center gap-1 font-medium ${outputMatches ? 'text-ok' : 'text-bad'}`}>
                <Icon name={outputMatches ? 'check' : 'x'} size={12} strokeWidth={2.4} />
                {outputMatches ? 'matches the documented output' : 'differs from the documented output'}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-col gap-3 lg:w-72">
        <div className="panel p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="stdin" className="label-caps">
              Standard input
            </label>
            {reads ? (
              <span className="rounded bg-accent/15 px-1.5 font-mono text-[10.5px] text-accent">
                {reads} read{reads === 1 ? '' : 's'}
              </span>
            ) : (
              <span className="text-[10.5px] text-fg-500">no read in source</span>
            )}
          </div>
          <textarea
            id="stdin"
            value={stdin}
            onChange={(e) => onStdinChange(e.target.value)}
            rows={4}
            spellCheck={false}
            placeholder="e.g. 42"
            className="w-full resize-y rounded-lg border border-ink-600 bg-ink-900 p-2 font-mono text-[12.5px] text-fg-100 placeholder:text-fg-500 focus:border-accent/60 focus:outline-none"
          />
          <p className="mt-1 text-[11.5px] leading-snug text-fg-500">
            Each <code>read</code> takes the next whitespace-separated token. Missing or mistyped input stops the program with{' '}
            <code>runtime: bad input</code>.
          </p>
          <button type="button" className="btn-primary mt-2 w-full justify-center" onClick={onRun} disabled={loading}>
            {loading ? <Spinner /> : <Icon name="play" size={13} />} Run
          </button>
        </div>
        {expected != null ? (
          <div className="panel p-3">
            <div className="label-caps mb-1.5">Documented output</div>
            <pre className="max-h-48 overflow-auto rounded-md bg-ink-900 p-2 font-mono text-[12px] text-fg-300">{expected}</pre>
            <p className="mt-1 text-[11px] text-fg-500">From the test suite oracle for {example.file}.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
