// Parser for the three-address code printed by `trace --tac` and inside
// the `--opt` sections. Format: docs/TAC_SPEC.md.

const OPERAND_RE = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\{[^}]*\}|\S+/g;
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z0-9_.]+$/;
const UNARY_OPS = new Set(['!', '-', '+']);
const BINARY_OPS = new Set(['+', '-', '*', '/', '%', '<', '>', '<=', '>=', '==', '!=', '&&', '||']);

// TAC names are always qualified (g.x, main.x, main.t0, main.L0).
export function isName(op) {
  return typeof op === 'string' && NAME_RE.test(op);
}

export function nameOwner(op) {
  if (!isName(op)) return null;
  return op.slice(0, op.indexOf('.'));
}

export function isTemp(op) {
  return isName(op) && /^t\d+$/.test(op.slice(op.lastIndexOf('.') + 1));
}

function splitOperands(s) {
  return s.match(OPERAND_RE) || [];
}

// Parse one TAC line into a structured instruction.
export function parseTacLine(text) {
  const t = text.trim();
  let m;
  if ((m = /^(\S+):$/.exec(t))) return { kind: 'label', label: m[1], names: [m[1]] };
  if ((m = /^goto (\S+)$/.exec(t))) return { kind: 'goto', label: m[1], names: [m[1]] };
  if ((m = /^ifFalse (.+) goto (\S+)$/.exec(t))) return { kind: 'ifz', src: m[1], label: m[2], names: [m[1], m[2]] };
  if ((m = /^return (.+)$/.exec(t))) return { kind: 'ret', src: m[1], names: [m[1]] };
  if ((m = /^param (.+)$/.exec(t))) return { kind: 'param', src: m[1], names: [m[1]] };
  if ((m = /^write (.+)$/.exec(t))) return { kind: 'write', src: m[1], names: [m[1]] };
  if ((m = /^read (\S+)$/.exec(t))) return { kind: 'read', dst: m[1], names: [m[1]] };
  const eq = t.indexOf(' = ');
  if (eq < 0) return { kind: 'unknown', names: [] };
  const lhs = t.slice(0, eq);
  const rhs = t.slice(eq + 3);
  if ((m = /^([A-Za-z_][\w.]*)\[(\S+)\]$/.exec(lhs))) {
    return { kind: 'store', base: m[1], idx: m[2], src: rhs, names: [m[1], m[2], rhs] };
  }
  if ((m = /^call (\S+), (\d+)$/.exec(rhs))) {
    return { kind: 'call', dst: lhs, fn: m[1], argc: Number(m[2]), names: [lhs] };
  }
  if ((m = /^field (\S+), (\w+)$/.exec(rhs))) {
    return { kind: 'field', dst: lhs, src: m[1], field: m[2], names: [lhs, m[1]] };
  }
  if ((m = /^([A-Za-z_][\w.]*)\[(\S+)\]$/.exec(rhs))) {
    return { kind: 'load', dst: lhs, base: m[1], idx: m[2], names: [lhs, m[1], m[2]] };
  }
  const ops = splitOperands(rhs);
  if (ops.length === 2 && UNARY_OPS.has(ops[0])) {
    return { kind: 'un', dst: lhs, op: ops[0], a: ops[1], names: [lhs, ops[1]] };
  }
  if (ops.length === 3 && BINARY_OPS.has(ops[1])) {
    return { kind: 'bin', dst: lhs, op: ops[1], a: ops[0], b: ops[2], names: [lhs, ops[0], ops[2]] };
  }
  return { kind: 'copy', dst: lhs, src: rhs, names: [lhs, rhs] };
}

export function parseTac(text) {
  if (!text) return [];
  return text
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l, i) => ({ n: i + 1, text: l, inst: parseTacLine(l) }));
}

export function countInstructions(lines) {
  return lines.filter((l) => l.inst.kind !== 'label').length;
}

// The function that owns a line, read from the qualified names it uses.
// `g` is the global table. A call's callee name is not an owner.
function lineOwner(inst) {
  for (const nm of inst.names) {
    const o = nameOwner(nm);
    if (o) return o;
  }
  return null;
}

// Function names in declaration order, read from the source text.
export function functionNamesFromSource(source) {
  if (!source) return [];
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  const out = [];
  const re = /\bfn\s+[A-Za-z_]\w*\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(stripped))) out.push(m[1]);
  return out;
}

// Group TAC lines by function. tac_print() omits the @function labels, so
// the owner of each line is read from its qualified names (main.x,
// fact.t0). Lines that mention no name at all (`return 0`, `write 5`) are
// placed by declaration order: a function whose body names nothing gets
// the lines between its neighbours. The result is marked `inferred`.
export function groupTacByFunction(lines, fnOrder = []) {
  const groups = [];
  const ensure = (name) => {
    let g = groups.find((x) => x.name === name);
    if (!g) {
      g = { name, lines: [] };
      groups.push(g);
    }
    return g;
  };
  const order = fnOrder.slice();
  const idxOf = (name) => order.indexOf(name);

  let current = null; // name of the group we are in
  let pending = [];

  const flushPending = (nextName, final = false) => {
    if (!pending.length) return;
    const cur = current;
    const atStart = cur === null || cur === 'g';
    if (final) {
      // End of list: unnamed lines finish the current function, and the
      // last return-terminated segments go to functions never seen.
      const from = atStart ? -1 : idxOf(cur);
      const rest = order.slice(from + 1).filter((nm) => !groups.some((g) => g.name === nm));
      const segs = [];
      let seg = [];
      for (const l of pending) {
        seg.push(l);
        if (l.inst.kind === 'ret') {
          segs.push(seg);
          seg = [];
        }
      }
      if (seg.length) segs.push(seg);
      const forRest = segs.splice(Math.max(atStart ? 0 : 1, segs.length - rest.length));
      const head = atStart ? rest[0] || 'main' : cur;
      segs.forEach((s) => s.forEach((l) => ensure(head).lines.push(l)));
      const offset = rest.length - forRest.length;
      forRest.forEach((s, i) => s.forEach((l) => ensure(rest[offset + i]).lines.push(l)));
      pending = [];
      return;
    }
    if (!nextName || nextName === cur || idxOf(nextName) < 0 || (!atStart && idxOf(cur) < 0)) {
      // Same function, or the declaration order is unknown.
      const target = cur && cur !== 'g' ? cur : nextName || cur || 'main';
      pending.forEach((l) => ensure(target).lines.push(l));
      pending = [];
      return;
    }
    const from = atStart ? -1 : idxOf(cur);
    const to = idxOf(nextName);
    const skipped = order.slice(from + 1, to);
    // Split pending lines into segments that each end with a return.
    const segs = [];
    let seg = [];
    for (const l of pending) {
      seg.push(l);
      if (l.inst.kind === 'ret') {
        segs.push(seg);
        seg = [];
      }
    }
    const tail = seg; // lines after the last return: start of nextName
    const forSkipped = segs.splice(Math.max(0, segs.length - skipped.length));
    // Earlier segments finish the current function.
    for (const s of segs) s.forEach((l) => ensure(atStart ? skipped[0] || nextName : cur).lines.push(l));
    const offset = skipped.length - forSkipped.length;
    forSkipped.forEach((s, i) => s.forEach((l) => ensure(skipped[offset + i]).lines.push(l)));
    tail.forEach((l) => ensure(nextName).lines.push(l));
    pending = [];
  };

  for (const l of lines) {
    const owner = lineOwner(l.inst);
    if (owner === null) {
      pending.push(l);
      continue;
    }
    if (owner === 'g' && current !== null && current !== 'g') {
      // A function body that writes a global: stays in that function.
      flushPending(current);
      ensure(current).lines.push(l);
      continue;
    }
    flushPending(owner);
    current = owner;
    ensure(owner).lines.push(l);
  }
  // Trailing unnamed lines belong to the current function, or to the
  // remaining functions in order when some were never seen.
  flushPending(null, true);
  // Present globals first, then functions in source order.
  const rank = (n) => (n === 'g' ? -1 : idxOf(n) < 0 ? 1e6 : idxOf(n));
  groups.sort((a, b) => rank(a.name) - rank(b.name));
  return groups.map((g) => ({ ...g, title: g.name === 'g' ? 'globals' : g.name }));
}

/* ---------- bytecode cost estimate from TAC (VM_SPEC.md rules) ---------- */

// The code generator rules in docs/VM_SPEC.md, "What the generator emits":
// an operand that is a name is a `load` (cost 3), a literal is a `movi`
// (cost 1); every result is a `store` (cost 3). This is used only to
// estimate what --asm would cost for TAC the compiler never turns into
// bytecode (the unoptimized list). The UI checks the estimator against the
// compiler's real `cost N` on the optimized TAC and hides the estimate if
// they disagree.
const ld = (x) => (isName(x) ? 3 : 1);
const BIN_COST = { '+': 1, '-': 1, '*': 2, '&&': 2, '/': 3, '%': 3, '<': 1, '>': 1, '<=': 1, '>=': 1, '==': 1, '!=': 1 };

export function estimateInstCost(inst) {
  switch (inst.kind) {
    case 'label': return { cost: 0, count: 0 };
    case 'copy': return { cost: ld(inst.src) + 3, count: 2 };
    case 'un': return { cost: ld(inst.a) + 1 + 3, count: 3 };
    case 'bin':
      if (inst.op === '||') return { cost: ld(inst.a) + ld(inst.b) + 3 + 3, count: 6 };
      return { cost: ld(inst.a) + ld(inst.b) + (BIN_COST[inst.op] ?? 1) + 3, count: 4 };
    case 'load': return { cost: 3 + ld(inst.idx) + 3 + 3, count: 4 };
    case 'field': return { cost: 3 + 1 + 3 + 3, count: 4 };
    case 'store': return { cost: 3 + ld(inst.idx) + ld(inst.src) + 3, count: 4 };
    case 'param': return { cost: ld(inst.src) + 1, count: 2 };
    case 'call': return { cost: 2 + 3, count: 2 };
    case 'ret': return { cost: ld(inst.src) + 1, count: 2 };
    case 'read': return { cost: 3 + 3, count: 2 };
    case 'write': return { cost: ld(inst.src) + 3, count: 2 };
    case 'ifz': return { cost: ld(inst.src) + 1, count: 2 };
    case 'goto': return { cost: 1, count: 1 };
    default: return { cost: null, count: null };
  }
}

export function estimateProgramCost(lines) {
  // Startup sequence after the global initializers: call main, 0 / halt.
  let cost = 3;
  let count = 2;
  for (const l of lines) {
    const e = estimateInstCost(l.inst);
    if (e.cost === null) return null;
    cost += e.cost;
    count += e.count;
  }
  return { cost, count };
}
