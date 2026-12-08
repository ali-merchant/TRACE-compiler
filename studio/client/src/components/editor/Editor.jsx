import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorState, Prec, StateEffect, StateField } from '@codemirror/state';
import { EditorView, keymap, Decoration } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { setDiagnostics, lintGutter } from '@codemirror/lint';
import { indentUnit } from '@codemirror/language';
import { traceLanguage, traceHighlight, traceTheme } from './traceLanguage.js';

// Briefly highlights the line the user jumped to from an error or token.
const flashEffect = StateEffect.define();
const flashField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(flashEffect)) {
        deco = e.value === null ? Decoration.none : Decoration.set([Decoration.line({ class: 'cm-flash-line' }).range(e.value)]);
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Converts compiler line:col (1-based) into a document range covering the
// word at that position.
function rangeFor(doc, line, col) {
  const ln = doc.line(Math.min(Math.max(line, 1), doc.lines));
  const from = Math.min(ln.from + Math.max(col - 1, 0), ln.to);
  const rest = doc.sliceString(from, ln.to);
  const m = /^("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|[A-Za-z_0-9.]+|&&|\|\||[=!<>]=|\S)/.exec(rest);
  const to = from + (m ? m[0].length : 0);
  if (to > from) return { from, to };
  // The error is at the end of the line: mark the last character instead.
  if (from > ln.from) return { from: from - 1, to: from };
  return { from, to: from };
}

const Editor = forwardRef(function Editor({ value, onChange, diagnostics, onRun, onCursor }, ref) {
  const host = useRef(null);
  const view = useRef(null);
  const handlers = useRef({ onChange, onRun, onCursor });
  handlers.current = { onChange, onRun, onCursor };

  useEffect(() => {
    const state = EditorState.create({
      doc: value,
      extensions: [
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              preventDefault: true,
              run: () => {
                handlers.current.onRun?.();
                return true;
              },
            },
          ]),
        ),
        basicSetup,
        keymap.of([indentWithTab]),
        indentUnit.of('  '),
        EditorState.tabSize.of(2),
        traceLanguage,
        traceHighlight,
        traceTheme,
        lintGutter(),
        flashField,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) handlers.current.onChange?.(u.state.doc.toString());
          if (u.selectionSet || u.docChanged) {
            const head = u.state.selection.main.head;
            const line = u.state.doc.lineAt(head);
            handlers.current.onCursor?.({ line: line.number, col: head - line.from + 1 });
          }
        }),
        EditorView.contentAttributes.of({ 'aria-label': 'TRACE source editor', spellcheck: 'false' }),
      ],
    });
    view.current = new EditorView({ state, parent: host.current });
    return () => {
      view.current?.destroy();
      view.current = null;
    };
    // The editor is created once; value updates are pushed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push outside changes (example loaded, file opened) into the editor.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const current = v.state.doc.toString();
    if (current !== value) {
      v.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  // Compiler diagnostics become squiggles and gutter markers.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const doc = v.state.doc;
    const list = (diagnostics || []).map((d) => {
      const { from, to } = rangeFor(doc, d.line, d.col);
      return {
        from,
        to: Math.max(to, from),
        severity: 'error',
        source: `${d.phase} · ${d.line}:${d.col}`,
        message: d.message,
      };
    });
    v.dispatch(setDiagnostics(v.state, list));
  }, [diagnostics, value]);

  useImperativeHandle(ref, () => ({
    jumpTo(line, col = 1) {
      const v = view.current;
      if (!v) return;
      const doc = v.state.doc;
      const ln = doc.line(Math.min(Math.max(line, 1), doc.lines));
      const pos = Math.min(ln.from + Math.max(col - 1, 0), ln.to);
      v.dispatch({
        selection: { anchor: pos },
        effects: [EditorView.scrollIntoView(pos, { y: 'center' }), flashEffect.of(ln.from)],
      });
      v.focus();
      window.setTimeout(() => {
        if (view.current) view.current.dispatch({ effects: flashEffect.of(null) });
      }, 900);
    },
    focus() {
      view.current?.focus();
    },
  }));

  return <div ref={host} className="h-full min-h-0 overflow-hidden" data-testid="editor" />;
});

export default Editor;
