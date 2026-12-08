import { useRef } from 'react';
import Icon from './Icon.jsx';
import ExampleMenu from './ExampleMenu.jsx';
import { Spinner } from './ui.jsx';

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative grid h-7 w-7 place-items-center rounded-lg border border-accent/35 bg-ink-800">
        <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden>
          <path d="M7 10h10M12 10v13" stroke="var(--color-accent)" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <circle cx="21.5" cy="18.5" r="4.2" fill="none" stroke="#e8edf4" strokeWidth="2.3" />
          <path d="M24.6 21.6l2.8 2.8" stroke="#e8edf4" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      </div>
      <div className="leading-none">
        <div className="text-[14px] font-semibold tracking-tight text-fg-100">
          TRACE <span className="text-accent">Studio</span>
        </div>
        <div className="mt-0.5 hidden text-[10.5px] text-fg-500 sm:block">compiler playground</div>
      </div>
    </div>
  );
}

export default function TopBar({
  examples,
  examplesLoading,
  examplesError,
  exampleId,
  onPickExample,
  onUpload,
  onDownload,
  onRun,
  loading,
  health,
  onOpenReference,
  onOpenAbout,
}) {
  const fileInput = useRef(null);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const compilerOk = health?.compiler?.found;

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-900/95 px-3 py-2 backdrop-blur sm:gap-3">
      <Logo />
      <div className="mx-1 hidden h-6 w-px bg-ink-700 md:block" />
      <ExampleMenu examples={examples} loading={examplesLoading} error={examplesError} currentId={exampleId} onPick={onPickExample} />
      <div className="flex items-center gap-1">
        <input
          ref={fileInput}
          type="file"
          accept=".lang,.txt,text/plain"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f);
            e.target.value = '';
          }}
        />
        <button type="button" className="btn" onClick={() => fileInput.current?.click()} title="Open a .lang file">
          <Icon name="upload" size={14} /> <span className="hidden sm:inline">Open</span>
        </button>
        <button type="button" className="btn" onClick={onDownload} title="Download the editor content as a .lang file">
          <Icon name="download" size={14} /> <span className="hidden sm:inline">Save</span>
        </button>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {health ? (
          <span
            className={`mr-1 hidden items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] lg:flex ${
              compilerOk ? 'border-ok/25 text-ok/90' : 'border-bad/30 text-bad'
            }`}
            title={`${health.compiler.path} (${health.compiler.mode})`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${compilerOk ? 'bg-ok' : 'bg-bad'}`} />
            {compilerOk ? `compiler ready${health.compiler.mode === 'wsl' ? ' (WSL)' : ''}` : 'compiler not built'}
          </span>
        ) : null}
        <button type="button" className="btn-ghost !h-8" onClick={onOpenReference} title="Language reference">
          <Icon name="book" size={15} /> <span className="hidden md:inline">Reference</span>
        </button>
        <button type="button" className="btn-ghost !h-8" onClick={onOpenAbout} title="About the compiler phases">
          <Icon name="info" size={15} /> <span className="hidden md:inline">About</span>
        </button>
        <button type="button" className="btn-primary" onClick={onRun} disabled={loading} title="Compile and run (Ctrl+Enter)">
          {loading ? <Spinner size={13} /> : <Icon name="play" size={12} />}
          <span>Run</span>
          <span className="hidden rounded bg-ink-950/15 px-1 font-mono text-[10px] font-medium sm:inline">{isMac ? '⌘' : 'Ctrl'}+↵</span>
        </button>
      </div>
    </header>
  );
}
