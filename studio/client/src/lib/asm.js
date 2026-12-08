import { asmCost, asmFamily } from './constants.js';

// Parser for the bytecode listing printed by `trace --asm`:
//   instruction lines (`load R1, main.n`), labels (`main.L0:`), function
//   entries (`@main:`), a `cost N` line, then optional
//   `peephole: deleted mov Rd, Rd` lines.
export function parseAsm(text) {
  const lines = [];
  let reportedCost = null;
  const notes = [];
  let fn = '(startup)';
  if (!text) return { lines, reportedCost, computedCost: 0, notes, functions: [] };
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    let m;
    if ((m = /^cost (\d+)$/.exec(t))) {
      reportedCost = Number(m[1]);
      continue;
    }
    if (t.startsWith('peephole:')) {
      notes.push(t);
      continue;
    }
    if ((m = /^@(\S+):$/.exec(t))) {
      fn = m[1];
      lines.push({ kind: 'function', text: t, name: m[1], cost: 0, fn });
      continue;
    }
    if ((m = /^(\S+):$/.exec(t))) {
      lines.push({ kind: 'label', text: t, name: m[1], cost: 0, fn });
      continue;
    }
    const sp = t.indexOf(' ');
    const mnemonic = sp < 0 ? t : t.slice(0, sp);
    const operands = sp < 0 ? '' : t.slice(sp + 1);
    lines.push({
      kind: 'inst',
      text: t,
      mnemonic,
      operands,
      cost: asmCost(mnemonic),
      family: asmFamily(mnemonic),
      fn,
    });
  }
  const insts = lines.filter((l) => l.kind === 'inst');
  const computedCost = insts.reduce((s, l) => s + (l.cost ?? 0), 0);

  // Per-function totals. The global initializers and `call main, 0 / halt`
  // come before the first @label.
  const fnMap = new Map();
  for (const l of insts) {
    const f = fnMap.get(l.fn) || { name: l.fn, count: 0, cost: 0 };
    f.count += 1;
    f.cost += l.cost ?? 0;
    fnMap.set(l.fn, f);
  }
  return { lines, reportedCost, computedCost, notes, functions: [...fnMap.values()], instructionCount: insts.length };
}

export function mnemonicDistribution(parsed) {
  const map = new Map();
  for (const l of parsed.lines) {
    if (l.kind !== 'inst') continue;
    const key = l.mnemonic.startsWith('cmp.') ? 'cmp' : l.mnemonic;
    const e = map.get(key) || { mnemonic: key, count: 0, cost: 0, family: l.family };
    e.count += 1;
    e.cost += l.cost ?? 0;
    map.set(key, e);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.mnemonic.localeCompare(b.mnemonic));
}
