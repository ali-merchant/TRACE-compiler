import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { KEYWORDS, TYPE_KEYWORDS } from '../../lib/constants.js';

const keywords = new Set(KEYWORDS);
const types = new Set(TYPE_KEYWORDS);

// A stream tokenizer that follows the lexical rules in language-spec.md:
// comments are // to end of line and /* ... */ (not nested); reals need
// digits on both sides of '.'; '.' after a name starts a field access.
export const traceLanguage = StreamLanguage.define({
  name: 'trace',
  startState: () => ({ inComment: false, afterDot: false }),
  copyState: (s) => ({ ...s }),
  token(stream, state) {
    if (state.inComment) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.inComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      state.inComment = true;
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.inComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    const afterDot = state.afterDot;
    state.afterDot = false;
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^'(?:[^'\\]|\\.)*'?/)) return 'string';
    if (stream.match(/^\d+\.\d+/) || stream.match(/^\d+/)) return 'number';
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const w = stream.current();
      if (afterDot) return 'fieldName';
      if (keywords.has(w)) return 'keyword';
      if (types.has(w)) return 'typeName';
      if (w === 'yes' || w === 'no') return 'bool';
      if (stream.match(/^\s*\(/, false)) return 'fnName';
      return 'variableName';
    }
    if (stream.match('.')) {
      state.afterDot = true;
      return 'punctuation';
    }
    if (stream.match(/^(?:&&|\|\||==|!=|>=|<=|[+\-*/%<>!=])/)) return 'operator';
    if (stream.match(/^[()[\]{}]/)) return 'bracket';
    stream.next();
    return 'punctuation';
  },
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
    closeBrackets: { brackets: ['(', '[', '{', '"', "'"] },
  },
  tokenTable: {
    fieldName: t.propertyName,
    fnName: t.function(t.variableName),
    typeName: t.typeName,
    bool: t.bool,
  },
});

export const traceHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.keyword, color: '#c4a7ff' },
    { tag: t.typeName, color: '#7dd3fc' },
    { tag: t.string, color: '#f5c07a' },
    { tag: t.number, color: '#f9a8d4' },
    { tag: t.bool, color: '#fb923c' },
    { tag: t.comment, color: '#5d6a7e', fontStyle: 'italic' },
    { tag: t.propertyName, color: '#86efac' },
    { tag: t.function(t.variableName), color: '#67e8f9' },
    { tag: t.variableName, color: '#dbe3ee' },
    { tag: t.operator, color: '#9aa7ba' },
    { tag: t.bracket, color: '#8a96aa' },
    { tag: t.punctuation, color: '#6f7b8f' },
  ]),
);

export const traceTheme = EditorView.theme(
  {
    '&': {
      color: '#dbe3ee',
      backgroundColor: 'transparent',
      fontSize: '13px',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
      lineHeight: '1.7',
    },
    '.cm-content': { caretColor: '#5eead4', padding: '10px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#5eead4', borderLeftWidth: '2px' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(45, 212, 191, 0.18) !important',
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: '#4f5b6e',
      border: 'none',
      paddingLeft: '4px',
    },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 8px', minWidth: '34px' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#aab4c4' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.025)' },
    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(45, 212, 191, 0.14)',
      outline: '1px solid rgba(45, 212, 191, 0.35)',
      color: 'inherit !important',
    },
    '.cm-foldGutter .cm-gutterElement': { color: '#4f5b6e' },
    '.cm-tooltip': {
      backgroundColor: '#12171f',
      border: '1px solid #283142',
      borderRadius: '8px',
      boxShadow: '0 10px 30px -10px rgba(0,0,0,.6)',
    },
    '.cm-tooltip-lint': { padding: '0' },
    '.cm-diagnostic': { padding: '6px 10px', fontFamily: "'Inter Variable', Inter, sans-serif", fontSize: '12.5px' },
    '.cm-diagnostic-error': { borderLeft: '3px solid #f87171' },
    '.cm-lintRange-error': {
      backgroundImage:
        "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='m0 3 l2 -2 l1 0 l2 2 l1 0' stroke='%23f87171' fill='none' stroke-width='1.1'/%3E%3C/svg%3E\")",
      backgroundColor: 'rgba(248, 113, 113, 0.10)',
    },
    '.cm-panels': { backgroundColor: '#12171f', color: '#cfd6e1' },
    '.cm-searchMatch': { backgroundColor: 'rgba(253, 230, 138, 0.18)' },
    '.cm-flash-line': { backgroundColor: 'rgba(45, 212, 191, 0.16)', transition: 'background-color .6s' },
  },
  { dark: true },
);
