import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { Spinner } from './ui.jsx';

export default function ExampleMenu({ examples, loading, error, currentId, onPick }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = examples.find((e) => e.id === currentId);
  const groups = [];
  for (const ex of examples) {
    let g = groups.find((x) => x.name === ex.group);
    if (!g) {
      g = { name: ex.group, items: [] };
      groups.push(g);
    }
    g.items.push(ex);
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="btn max-w-[260px]"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={loading && !examples.length}
      >
        {loading && !examples.length ? <Spinner size={13} /> : <Icon name="file" size={14} className="text-fg-400" />}
        <span className="truncate">{current ? current.title : 'Examples'}</span>
        <Icon name="chevronDown" size={13} className="text-fg-500" />
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label="Example programs"
          className="absolute top-full left-0 z-40 mt-1.5 max-h-[70vh] w-[360px] overflow-y-auto rounded-xl border border-ink-600 bg-ink-800 p-1.5 shadow-2xl shadow-black/50 animate-fade-in"
        >
          {error ? <div className="px-3 py-2 text-[12.5px] text-bad">{error}</div> : null}
          {!error && !examples.length ? <div className="px-3 py-2 text-[12.5px] text-fg-400">No programs found in tests/.</div> : null}
          {groups.map((g) => (
            <div key={g.name} className="mb-1">
              <div className="label-caps px-2.5 pt-2 pb-1">{g.name}</div>
              {g.items.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  role="option"
                  aria-selected={ex.id === currentId}
                  onClick={() => {
                    setOpen(false);
                    onPick(ex);
                  }}
                  className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-ink-700 ${
                    ex.id === currentId ? 'bg-ink-700' : ''
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-fg-100">{ex.title}</span>
                    <span className="font-mono text-[10.5px] text-fg-500">{ex.file.replace('tests/', '')}</span>
                    {ex.expectedOutput != null ? (
                      <span className="ml-auto rounded bg-ok/10 px-1 font-mono text-[10px] text-ok">oracle</span>
                    ) : ex.expectedErrorPhase ? (
                      <span className="ml-auto rounded bg-bad/10 px-1 font-mono text-[10px] text-bad">{ex.expectedErrorPhase}</span>
                    ) : ex.stdin ? (
                      <span className="ml-auto rounded bg-accent/10 px-1 font-mono text-[10px] text-accent">stdin</span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-fg-400">{ex.description}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
