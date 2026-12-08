import { OPT_PASSES } from './constants.js';
import { parseTac, countInstructions } from './tac.js';

// `trace --opt` prints, for each heading in OPTIMIZER_SPEC.md:
//   === <heading> ===        the TAC before the pass
//   === <heading> after ===  the TAC after the pass
// "basic blocks" has no pass function, so its pair is identical.
export function parseOpt(text) {
  const sections = [];
  let cur = null;
  for (const raw of (text || '').replace(/\r/g, '').split('\n')) {
    const m = /^=== (.+?)( after)? ===$/.exec(raw);
    if (m) {
      cur = { name: m[1], after: Boolean(m[2]), lines: [] };
      sections.push(cur);
      continue;
    }
    if (cur && raw.trim() !== '') cur.lines.push(raw);
  }
  const passes = [];
  for (const name of OPT_PASSES) {
    const before = sections.find((s) => s.name === name && !s.after);
    const after = sections.find((s) => s.name === name && s.after);
    if (!before || !after) continue;
    const diff = diffLines(before.lines, after.lines);
    passes.push({
      name,
      isNull: name === 'basic blocks',
      before: before.lines,
      after: after.lines,
      diff,
      summary: summarizeDiff(diff),
      countBefore: countInstructions(parseTac(before.lines.join('\n'))),
      countAfter: countInstructions(parseTac(after.lines.join('\n'))),
    });
  }
  const first = passes[0];
  const last = passes[passes.length - 1];
  return {
    passes,
    initial: first ? first.before : [],
    final: last ? last.after : [],
    countInitial: first ? first.countBefore : 0,
    countFinal: last ? last.countAfter : 0,
  };
}

// Longest-common-subsequence line diff. Returns rows of
//   { type: 'same' | 'removed' | 'added' | 'changed', left, right }
// where a removed line and an added line that write the same destination
// (`main.t1 = 2 * 3` -> `main.t1 = 6`) are paired as one 'changed' row.
export function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const raw = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      raw.push({ type: 'same', left: a[i], right: b[j], li: i, ri: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', left: a[i], li: i });
      i++;
    } else {
      raw.push({ type: 'added', right: b[j], ri: j });
      j++;
    }
  }
  while (i < n) raw.push({ type: 'removed', left: a[i], li: i++ });
  while (j < m) raw.push({ type: 'added', right: b[j], ri: j++ });

  // Pair removed/added runs into 'changed' rows by destination.
  const out = [];
  let k = 0;
  while (k < raw.length) {
    if (raw[k].type === 'same') {
      out.push(raw[k++]);
      continue;
    }
    const removed = [];
    const added = [];
    while (k < raw.length && raw[k].type !== 'same') {
      if (raw[k].type === 'removed') removed.push(raw[k]);
      else added.push(raw[k]);
      k++;
    }
    const usedAdded = new Set();
    const pairs = new Map();
    removed.forEach((r, ri) => {
      const d = destOf(r.left);
      const ai = added.findIndex((x, idx) => !usedAdded.has(idx) && d !== null && destOf(x.right) === d);
      if (ai >= 0) {
        usedAdded.add(ai);
        pairs.set(ri, ai);
      }
    });
    // Emit in a stable order: walk removed rows, placing each pair, then
    // any added rows that were not paired.
    removed.forEach((r, ri) => {
      if (pairs.has(ri)) {
        const a2 = added[pairs.get(ri)];
        out.push({ type: 'changed', left: r.left, right: a2.right, li: r.li, ri: a2.ri });
      } else {
        out.push(r);
      }
    });
    added.forEach((x, idx) => {
      if (!usedAdded.has(idx)) out.push(x);
    });
  }
  // A line removed in one place and added verbatim in another was moved
  // (loop-invariant code motion hoists instructions this way).
  const addedTexts = new Map();
  for (const r of out) if (r.type === 'added') addedTexts.set(r.right, (addedTexts.get(r.right) || 0) + 1);
  const movedTexts = new Map();
  for (const r of out) {
    if (r.type === 'removed' && addedTexts.get(r.left) > 0) {
      addedTexts.set(r.left, addedTexts.get(r.left) - 1);
      movedTexts.set(r.left, (movedTexts.get(r.left) || 0) + 1);
      r.moved = true;
    }
  }
  for (const r of out) {
    if (r.type === 'added' && movedTexts.get(r.right) > 0) {
      movedTexts.set(r.right, movedTexts.get(r.right) - 1);
      r.moved = true;
    }
  }
  return out;
}

function destOf(line) {
  if (!line) return null;
  const t = line.trim();
  const eq = t.indexOf(' = ');
  if (eq > 0) return t.slice(0, eq);
  const m = /^(write|param|return|ifFalse|goto|read) /.exec(t);
  return m ? `${m[1]}#` : null;
}

export function summarizeDiff(diff) {
  const s = { changed: 0, removed: 0, added: 0, same: 0, moved: 0 };
  for (const r of diff) {
    if (r.moved) {
      if (r.type === 'removed') s.moved += 1;
      continue;
    }
    s[r.type] += 1;
  }
  s.total = s.changed + s.removed + s.added + s.moved;
  return s;
}

export function describeSummary(name, s) {
  if (!s.total) return `${name} made no changes`;
  const parts = [];
  if (s.changed) parts.push(`changed ${s.changed} instruction${s.changed === 1 ? '' : 's'}`);
  if (s.moved) parts.push(`moved ${s.moved} line${s.moved === 1 ? '' : 's'}`);
  if (s.removed) parts.push(`removed ${s.removed}`);
  if (s.added) parts.push(`added ${s.added}`);
  return `${name} ${parts.join(', ')}`;
}

// Pick out what changed inside a 'changed' row, for word-level highlight.
export function wordDiff(left, right) {
  const a = left.split(/(\s+)/);
  const b = right.split(/(\s+)/);
  // Common prefix and suffix of whitespace-separated pieces.
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return {
    left: { pre: a.slice(0, p).join(''), mid: a.slice(p, a.length - s).join(''), post: a.slice(a.length - s).join('') },
    right: { pre: b.slice(0, p).join(''), mid: b.slice(p, b.length - s).join(''), post: b.slice(b.length - s).join('') },
  };
}
