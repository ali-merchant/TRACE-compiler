import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { compileAll, fetchExamples, fetchHealth } from './api.js';
import TopBar from './components/TopBar.jsx';
import Pipeline from './components/Pipeline.jsx';
import ErrorPanel from './components/ErrorPanel.jsx';
import Editor from './components/editor/Editor.jsx';
import Drawer from './components/Drawer.jsx';
import LanguageReference from './components/LanguageReference.jsx';
import About from './components/About.jsx';
import Icon from './components/Icon.jsx';
import { SkeletonLines } from './components/ui.jsx';
import TokensTab from './components/tabs/TokensTab.jsx';
import AstTab from './components/tabs/AstTab.jsx';
import TacTab from './components/tabs/TacTab.jsx';
import OptimizerTab from './components/tabs/OptimizerTab.jsx';
import BytecodeTab from './components/tabs/BytecodeTab.jsx';
import RunTab from './components/tabs/RunTab.jsx';
import CompareTab from './components/tabs/CompareTab.jsx';

const LS = {
  source: 'trace-studio:source',
  stdin: 'trace-studio:stdin',
  tab: 'trace-studio:tab',
  file: 'trace-studio:file',
  example: 'trace-studio:example',
  split: 'trace-studio:split',
};
const MAX_UPLOAD_BYTES = 64 * 1024;

// Shown on the very first visit, before the examples arrive. It is
// tests/03_events.lang.
const DEFAULT_SOURCE = `// Three supplied events. The write whose parent is 10 is event 3.

fn num main() {
  event log[3] = {
    { id: 1, seq: 1, pid: 10, parent: 1, op: "spawn", target: "shell" },
    { id: 2, seq: 2, pid: 20, parent: 10, op: "spawn", target: "helper" },
    { id: 3, seq: 3, pid: 20, parent: 10, op: "write", target: "/tmp/x" }
  };
  num i = 0;

  for (i = 0; i < 3; i = i + 1) {
    if (log[i].op == "write" && log[i].parent == 10) {
      write log[i].id;
    }
  }
  return 0;
}
`;

const TABS = [
  { id: 'tokens', label: 'Tokens', icon: 'tokens', phase: 'lexer' },
  { id: 'ast', label: 'AST', icon: 'tree', phase: 'parser' },
  { id: 'tac', label: 'TAC', icon: 'list', phase: 'tac' },
  { id: 'opt', label: 'Optimizer', icon: 'zap', phase: 'optimizer' },
  { id: 'asm', label: 'Bytecode', icon: 'cpu', phase: 'bytecode' },
  { id: 'run', label: 'Run', icon: 'terminal', phase: 'vm' },
  { id: 'compare', label: 'Compare', icon: 'compare', phase: 'optimizer' },
];

function load(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode): autosave is skipped */
  }
}

export default function App() {
  const [source, setSource] = useState(() => load(LS.source, DEFAULT_SOURCE));
  const [stdin, setStdin] = useState(() => load(LS.stdin, ''));
  const [fileName, setFileName] = useState(() => load(LS.file, '03_events.lang'));
  const [exampleId, setExampleId] = useState(() => load(LS.example, '03_events') || null);
  const [tab, setTab] = useState(() => load(LS.tab, 'run'));
  const [split, setSplit] = useState(() => Number(load(LS.split, '44')) || 44);

  const [examples, setExamples] = useState([]);
  const [examplesLoading, setExamplesLoading] = useState(true);
  const [examplesError, setExamplesError] = useState(null);
  const [health, setHealth] = useState(null);

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [notice, setNotice] = useState(null);

  const editorRef = useRef(null);
  const mainRef = useRef(null);
  const abortRef = useRef(null);
  const sourceRef = useRef(source);
  const stdinRef = useRef(stdin);
  sourceRef.current = source;
  stdinRef.current = stdin;

  // Autosave (debounced for the source).
  useEffect(() => {
    const t = window.setTimeout(() => save(LS.source, source), 300);
    return () => window.clearTimeout(t);
  }, [source]);
  useEffect(() => save(LS.stdin, stdin), [stdin]);
  useEffect(() => save(LS.tab, tab), [tab]);
  useEffect(() => save(LS.file, fileName), [fileName]);
  useEffect(() => save(LS.example, exampleId), [exampleId]);
  useEffect(() => save(LS.split, String(Math.round(split))), [split]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const compile = useCallback(async (src, input) => {
    const text = src ?? sourceRef.current;
    const inp = input ?? stdinRef.current;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setRequestError(null);
    try {
      const res = await compileAll(text, inp, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setResult({ ...res, source: text });
    } catch (e) {
      if (e.name === 'AbortError') return;
      setRequestError(e.message);
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, []);

  // First load: health, examples, and one compile of whatever is in the editor.
  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal).then(setHealth).catch(() => {});
    fetchExamples(ctrl.signal)
      .then((list) => {
        setExamples(list);
        setExamplesLoading(false);
      })
      .catch((e) => {
        if (e.name === 'AbortError') return;
        setExamplesError(e.message);
        setExamplesLoading(false);
      });
    compile();
    return () => ctrl.abort();
  }, [compile]);

  // Ctrl/Cmd+Enter anywhere (the editor handles its own and stops it).
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.defaultPrevented) {
        e.preventDefault();
        compile();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compile]);

  const pickExample = useCallback(
    (ex) => {
      setSource(ex.source);
      setStdin(ex.stdin || '');
      setFileName(`${ex.id}.lang`);
      setExampleId(ex.id);
      if (ex.expectedErrorPhase === 'syntax') setTab('ast');
      else if (ex.expectedErrorPhase === 'semantic') setTab('tac');
      else if (ex.expectedErrorPhase) setTab('tokens');
      compile(ex.source, ex.stdin || '');
    },
    [compile],
  );

  const onUpload = useCallback(
    (file) => {
      if (file.size > MAX_UPLOAD_BYTES) {
        setNotice({ tone: 'bad', text: `${file.name} is larger than 64 KB, the server limit.` });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result).replace(/\r\n/g, '\n');
        setSource(text);
        setFileName(file.name);
        setExampleId(null);
        setNotice({ tone: 'ok', text: `Opened ${file.name}` });
        compile(text);
      };
      reader.onerror = () => setNotice({ tone: 'bad', text: `Could not read ${file.name}` });
      reader.readAsText(file);
    },
    [compile],
  );

  const onDownload = useCallback(() => {
    const name = /\.lang$/i.test(fileName) ? fileName : `${fileName || 'main'}.lang`;
    const blob = new Blob([sourceRef.current], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [fileName]);

  const jumpTo = useCallback((line, col) => editorRef.current?.jumpTo(line, col), []);

  const example = examples.find((e) => e.id === exampleId) || null;
  const exampleUnchanged = Boolean(example && example.source === source);
  const stale = Boolean(result && result.source !== source);
  const stages = result?.stages || {};
  const diagnostics = useMemo(() => result?.errors || [], [result]);
  const phaseStatus = useMemo(() => Object.fromEntries((result?.phases || []).map((p) => [p.id, p.status])), [result]);

  // Drag the divider between the editor and the output panel.
  const startDrag = (e) => {
    e.preventDefault();
    const rect = mainRef.current.getBoundingClientRect();
    const move = (ev) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplit(Math.min(70, Math.max(26, pct)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const firstLoad = loading && !result;
  let content;
  if (firstLoad) content = <SkeletonLines rows={14} />;
  else if (tab === 'tokens') content = <TokensTab stage={stages.tokens} onJump={jumpTo} />;
  else if (tab === 'ast') content = <AstTab stage={stages.ast} onJump={jumpTo} />;
  else if (tab === 'tac') content = <TacTab tacStage={stages.tac} optStage={stages.opt} source={result?.source} />;
  else if (tab === 'opt') content = <OptimizerTab stage={stages.opt} />;
  else if (tab === 'asm') content = <BytecodeTab stage={stages.asm} />;
  else if (tab === 'compare') content = <CompareTab result={result} />;
  else
    content = (
      <RunTab
        result={result}
        stdin={stdin}
        onStdinChange={setStdin}
        onRun={() => compile()}
        loading={loading}
        source={source}
        example={example}
        exampleUnchanged={exampleUnchanged}
      />
    );

  return (
    <div className="flex min-h-full flex-col lg:h-full">
      <TopBar
        examples={examples}
        examplesLoading={examplesLoading}
        examplesError={examplesError}
        exampleId={exampleUnchanged ? exampleId : null}
        onPickExample={pickExample}
        onUpload={onUpload}
        onDownload={onDownload}
        onRun={() => compile()}
        loading={loading}
        health={health}
        onOpenReference={() => setDrawer('reference')}
        onOpenAbout={() => setDrawer('about')}
      />

      {health && !health.compiler.found ? (
        <div className="flex items-center gap-2 border-b border-bad/25 bg-bad/[0.08] px-4 py-2 text-[12.5px] text-bad">
          <Icon name="alert" size={14} />
          The compiler binary was not found at <code className="font-mono">{health.compiler.path}</code>. Run <code>make</code> in the
          repository root, then restart <code>npm run dev</code>.
        </div>
      ) : null}

      <div className="shrink-0 border-b border-ink-700 bg-ink-900 px-2 py-2">
        <Pipeline result={result} loading={loading} onSelectTab={setTab} activeTab={tab} />
      </div>

      <main ref={mainRef} className="flex flex-col gap-0 lg:min-h-0 lg:flex-1 lg:flex-row" style={{ '--split': `${split}%` }}>
        <section className="flex h-[62vh] min-w-0 flex-col border-b border-ink-700 bg-ink-900 editor-pane lg:h-auto lg:border-b-0">
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-ink-700 bg-ink-850 px-3">
            <Icon name="code" size={14} className="text-accent" />
            <span className="font-mono text-[12.5px] text-fg-100">{fileName || 'main.lang'}</span>
            {exampleId && !exampleUnchanged && example ? (
              <span className="text-[11px] text-warn/90">modified</span>
            ) : null}
            {exampleUnchanged ? (
              <span className="hidden min-w-0 truncate text-[11.5px] text-fg-500 xl:inline" title={example.description}>
                — {example.description}
              </span>
            ) : null}
            <span className="ml-auto text-[11px] text-fg-500">autosaved</span>
          </div>
          <div className="min-h-0 flex-1">
            <Editor
              ref={editorRef}
              value={source}
              onChange={setSource}
              diagnostics={diagnostics}
              onRun={() => compile()}
              onCursor={setCursor}
            />
          </div>
          <ErrorPanel
            result={result}
            loading={loading}
            requestError={requestError}
            stale={stale}
            onJump={jumpTo}
            cursor={cursor}
          />
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor"
          onPointerDown={startDrag}
          className="group relative hidden w-1.5 shrink-0 cursor-col-resize bg-ink-800 transition-colors hover:bg-accent/40 lg:block"
        >
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ink-600 group-hover:bg-accent" />
        </div>

        <section className="flex min-h-[75vh] min-w-0 flex-1 flex-col bg-ink-850 lg:min-h-0">
          <div role="tablist" aria-label="Compiler output" className="flex h-10 shrink-0 items-end gap-0.5 overflow-x-auto border-b border-ink-700 px-2">
            {TABS.map((t) => {
              const st = phaseStatus[t.phase];
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-t-lg px-3 text-[12.5px] font-medium transition-colors ${
                    active ? 'bg-ink-800 text-fg-100' : 'text-fg-400 hover:text-fg-200'
                  }`}
                >
                  <Icon name={t.icon} size={14} className={active ? 'text-accent' : ''} />
                  {t.label}
                  {result && !loading ? (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        st === 'pass' ? 'bg-ok/80' : st === 'fail' ? 'bg-bad' : 'bg-ink-500'
                      }`}
                      aria-label={st}
                    />
                  ) : null}
                  {active ? <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" /> : null}
                </button>
              );
            })}
            {loading && result ? (
              <span className="ml-auto flex items-center gap-1.5 self-center pr-1 text-[11.5px] text-fg-500">
                <Icon name="loader" size={12} className="animate-spin" /> updating
              </span>
            ) : null}
          </div>
          <div role="tabpanel" key={tab} className="min-h-0 flex-1 overflow-hidden bg-ink-800/40 animate-fade-in">
            {content}
          </div>
        </section>
      </main>

      {notice ? (
        <div
          role="status"
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-3 py-2 text-[12.5px] shadow-xl animate-fade-in ${
            notice.tone === 'bad' ? 'border-bad/40 bg-ink-800 text-bad' : 'border-ok/30 bg-ink-800 text-fg-100'
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <Drawer open={drawer === 'reference'} onClose={() => setDrawer(null)} title="Language reference" icon="book">
        <LanguageReference />
      </Drawer>
      <Drawer open={drawer === 'about'} onClose={() => setDrawer(null)} title="About the TRACE compiler" icon="info">
        <About />
      </Drawer>
    </div>
  );
}
