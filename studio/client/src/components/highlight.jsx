// Read-only syntax colouring for TAC and bytecode lines.
import { isName, isTemp } from '../lib/tac.js';

const TAC_KEYWORDS = new Set(['goto', 'ifFalse', 'return', 'param', 'call', 'write', 'read', 'field']);
const PIECE_RE = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\{[^}]*\}|\s+|[^\s,]+|,)/g;

function classForOperand(tok) {
  if (/^\s+$/.test(tok) || tok === ',') return 'text-syn-punct';
  if (tok.startsWith('"') || tok.startsWith("'")) return 'text-syn-string';
  if (tok.startsWith('{')) return 'text-syn-string';
  if (tok === 'yes' || tok === 'no') return 'text-syn-bool';
  if (/^-?\d/.test(tok)) return 'text-syn-number';
  return null;
}

export function TacLine({ text }) {
  const t = text.trim();
  if (/^\S+:$/.test(t)) {
    return <span className="font-semibold text-syn-label">{t}</span>;
  }
  const pieces = t.match(PIECE_RE) || [];
  let afterCall = false;
  return (
    <>
      {pieces.map((p, i) => {
        let cls = classForOperand(p);
        if (!cls) {
          if (TAC_KEYWORDS.has(p)) cls = 'text-syn-keyword';
          else if (afterCall) cls = 'text-syn-fn';
          else if (/^\S+\.L\d+$/.test(p)) cls = 'text-syn-label';
          else if (isTemp(p)) cls = 'text-syn-temp';
          else if (isName(p) || /^[A-Za-z_][\w.]*\[/.test(p)) cls = 'text-syn-ident';
          else if (/^[=+\-*/%<>!&|]+$/.test(p)) cls = 'text-syn-op';
          else cls = 'text-fg-300';
        }
        if (p === 'call') afterCall = true;
        else if (!/^\s+$/.test(p)) afterCall = false;
        return (
          <span key={i} className={cls}>
            {p}
          </span>
        );
      })}
    </>
  );
}

const FAMILY_CLASS = {
  memory: 'text-sky-300',
  move: 'text-syn-temp',
  arithmetic: 'text-syn-number',
  compare: 'text-syn-keyword',
  control: 'text-syn-keyword',
  io: 'text-syn-field',
  other: 'text-fg-300',
};

export function AsmLine({ line }) {
  if (line.kind === 'function') return <span className="font-semibold text-syn-fn">{line.text}</span>;
  if (line.kind === 'label') return <span className="font-semibold text-syn-label">{line.text}</span>;
  const parts = line.operands.match(PIECE_RE) || [];
  return (
    <>
      <span className={`font-semibold ${FAMILY_CLASS[line.family] || 'text-fg-200'}`}>{line.mnemonic}</span>
      {parts.length ? ' ' : null}
      {parts.map((p, i) => {
        let cls = classForOperand(p);
        if (!cls) {
          if (/^R\d$/.test(p)) cls = 'text-fg-300';
          else if (/^\S+\.L\d+$/.test(p)) cls = 'text-syn-label';
          else if (line.mnemonic === 'call' && i === 0) cls = 'text-syn-fn';
          else if (isTemp(p)) cls = 'text-syn-temp';
          else if (isName(p)) cls = 'text-syn-ident';
          else cls = 'text-fg-300';
        }
        return (
          <span key={i} className={cls}>
            {p}
          </span>
        );
      })}
    </>
  );
}

export const FAMILY_COLORS = {
  memory: '#7dd3fc',
  move: '#8fb3d9',
  arithmetic: '#f9a8d4',
  compare: '#c4a7ff',
  control: '#a78bfa',
  io: '#86efac',
  other: '#aab4c4',
};
