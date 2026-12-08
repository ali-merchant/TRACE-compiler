import { Fragment, useMemo } from 'react';
import { wordDiff } from '../lib/opt.js';
import { TacLine } from './highlight.jsx';

const ROW = {
  same: { l: '', r: '', ml: ' ', mr: ' ' },
  removed: { l: 'bg-bad/[0.11]', r: 'bg-ink-900/60', ml: '−', mr: '' },
  added: { l: 'bg-ink-900/60', r: 'bg-ok/[0.10]', ml: '', mr: '+' },
  changed: { l: 'bg-warn/[0.08]', r: 'bg-warn/[0.10]', ml: '~', mr: '~' },
};
const TWO_COLS = { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' };
const MOVED_L = 'bg-sky-400/[0.08]';
const MOVED_R = 'bg-sky-400/[0.10]';

function markerCls(type, moved) {
  if (moved) return 'text-sky-300';
  if (type === 'removed') return 'text-bad';
  if (type === 'added') return 'text-ok';
  if (type === 'changed') return 'text-warn';
  return 'text-transparent';
}

function Changed({ text, other, side }) {
  const w = wordDiff(side === 'l' ? text : other, side === 'l' ? other : text);
  const part = side === 'l' ? w.left : w.right;
  return (
    <span className="text-fg-200">
      <span className="opacity-80">{part.pre}</span>
      <mark className={`rounded-sm px-0.5 ${side === 'l' ? 'bg-bad/25 text-red-200' : 'bg-ok/25 text-green-200'}`}>{part.mid}</mark>
      <span className="opacity-80">{part.post}</span>
    </span>
  );
}

// Collapses long runs of unchanged rows into a single divider.
function withFolds(rows, fold) {
  if (!fold) return rows.map((r) => ({ row: r }));
  const out = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].type !== 'same') {
      out.push({ row: rows[i++] });
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j].type === 'same') j++;
    const run = j - i;
    const keepHead = i === 0 ? 0 : 2;
    const keepTail = j === rows.length ? 0 : 2;
    if (run > keepHead + keepTail + 2) {
      for (let k = i; k < i + keepHead; k++) out.push({ row: rows[k] });
      out.push({ fold: run - keepHead - keepTail });
      for (let k = j - keepTail; k < j; k++) out.push({ row: rows[k] });
    } else {
      for (let k = i; k < j; k++) out.push({ row: rows[k] });
    }
    i = j;
  }
  return out;
}

export default function DiffView({ diff, mode = 'split', fold = false, leftTitle = 'Before', rightTitle = 'After' }) {
  const items = useMemo(() => withFolds(diff, fold), [diff, fold]);
  // Running line numbers for each side.
  let ln = 0;
  let rn = 0;

  if (mode === 'unified') {
    return (
      <div className="code overflow-x-auto rounded-lg border border-ink-700 bg-ink-900/50 py-1">
        {items.map((it, idx) => {
          if (it.fold) {
            ln += it.fold;
            rn += it.fold;
            return <FoldRow key={`f${idx}`} n={it.fold} />;
          }
          const r = it.row;
          const out = [];
          if (r.type === 'same') {
            ln++;
            rn++;
            out.push(
              <UnifiedRow key={`s${idx}`} l={ln} r={rn} marker=" " cls="" text={r.left} />,
            );
          } else {
            if (r.type === 'removed' || r.type === 'changed') {
              ln++;
              out.push(
                <UnifiedRow
                  key={`r${idx}`}
                  l={ln}
                  marker={r.moved ? '↕' : '−'}
                  markerCls={markerCls('removed', r.moved)}
                  cls={r.moved ? MOVED_L : 'bg-bad/[0.11]'}
                  text={r.left}
                  changedWith={r.type === 'changed' ? r.right : null}
                  side="l"
                />,
              );
            }
            if (r.type === 'added' || r.type === 'changed') {
              rn++;
              out.push(
                <UnifiedRow
                  key={`a${idx}`}
                  r={rn}
                  marker={r.moved ? '↕' : '+'}
                  markerCls={markerCls('added', r.moved)}
                  cls={r.moved ? MOVED_R : 'bg-ok/[0.10]'}
                  text={r.right}
                  changedWith={r.type === 'changed' ? r.left : null}
                  side="r"
                />,
              );
            }
          }
          return <Fragment key={idx}>{out}</Fragment>;
        })}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-ink-700 bg-ink-900/50">
      <div style={TWO_COLS} className="grid min-w-[640px] border-b border-ink-700 bg-ink-800/70 text-[11px] font-semibold tracking-wide text-fg-400 uppercase">
        <div className="border-r border-ink-700 px-3 py-1.5">{leftTitle}</div>
        <div className="px-3 py-1.5">{rightTitle}</div>
      </div>
      <div className="code min-w-[640px] py-1">
        {items.map((it, idx) => {
          if (it.fold) {
            ln += it.fold;
            rn += it.fold;
            return <FoldRow key={`f${idx}`} n={it.fold} split />;
          }
          const r = it.row;
          const st = ROW[r.type];
          const hasL = r.type !== 'added';
          const hasR = r.type !== 'removed';
          if (hasL) ln++;
          if (hasR) rn++;
          return (
            <div key={idx} style={TWO_COLS} className="grid">
              <div className={`flex min-w-0 gap-2 overflow-hidden border-r border-ink-800 px-2 ${r.moved ? MOVED_L : st.l}`}>
                <span className="w-7 shrink-0 text-right text-fg-500/70 select-none tabular-nums">{hasL ? ln : ''}</span>
                <span className={`w-3 shrink-0 select-none ${markerCls(r.type === 'added' ? 'same' : r.type, r.moved)}`}>
                  {hasL ? (r.moved ? '↕' : st.ml) : ''}
                </span>
                <span className="min-w-0 truncate whitespace-pre" title={hasL ? r.left : undefined}>
                  {!hasL ? null : r.type === 'changed' ? <Changed text={r.left} other={r.right} side="l" /> : <TacLine text={r.left} />}
                </span>
              </div>
              <div className={`flex min-w-0 gap-2 overflow-hidden px-2 ${r.moved ? MOVED_R : st.r}`}>
                <span className="w-7 shrink-0 text-right text-fg-500/70 select-none tabular-nums">{hasR ? rn : ''}</span>
                <span className={`w-3 shrink-0 select-none ${markerCls(r.type === 'removed' ? 'same' : r.type, r.moved)}`}>
                  {hasR ? (r.moved ? '↕' : st.mr) : ''}
                </span>
                <span className="min-w-0 truncate whitespace-pre" title={hasR ? r.right : undefined}>
                  {!hasR ? null : r.type === 'changed' ? <Changed text={r.right} other={r.left} side="r" /> : <TacLine text={r.right} />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function UnifiedRow({ l, r, marker, markerCls: mcls = 'text-transparent', cls, text, changedWith, side }) {
  return (
    <div className={`flex gap-2 px-2 ${cls}`}>
      <span className="w-7 shrink-0 text-right text-fg-500/70 select-none tabular-nums">{l ?? ''}</span>
      <span className="w-7 shrink-0 text-right text-fg-500/70 select-none tabular-nums">{r ?? ''}</span>
      <span className={`w-3 shrink-0 select-none ${mcls}`}>{marker}</span>
      <span className="whitespace-pre">
        {changedWith !== null && changedWith !== undefined ? <Changed text={text} other={changedWith} side={side} /> : <TacLine text={text} />}
      </span>
    </div>
  );
}

function FoldRow({ n, split }) {
  return (
    <div className={`my-0.5 flex items-center gap-2 bg-ink-800/50 px-3 py-0.5 text-[11px] text-fg-500 ${split ? '' : ''}`}>
      <span className="h-px flex-1 bg-ink-700" />
      {n} unchanged line{n === 1 ? '' : 's'}
      <span className="h-px flex-1 bg-ink-700" />
    </div>
  );
}

export function DiffLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-fg-500">
      <span className="flex items-center gap-1">
        <span className="h-2.5 w-2.5 rounded-sm bg-bad/40" /> removed
      </span>
      <span className="flex items-center gap-1">
        <span className="h-2.5 w-2.5 rounded-sm bg-ok/40" /> added
      </span>
      <span className="flex items-center gap-1">
        <span className="h-2.5 w-2.5 rounded-sm bg-warn/40" /> changed
      </span>
      <span className="flex items-center gap-1">
        <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/40" /> moved
      </span>
    </div>
  );
}
