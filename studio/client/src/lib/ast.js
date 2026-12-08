import { OPERATOR_CODES, TYPE_NAMES } from './constants.js';

// Parser for the text that `trace --ast` prints.
//
// The printer in ast.c is not a plain "indent = depth" printer:
//   * print_node() indents by d, and for a statement node print_stmt()
//     indents by d again, so a statement inside a block starts at 2*d levels
//     and a nested `{ }` block statement at 3*d levels.
//   * AssignExpr(...) prints a statement with a trailing newline, so
//     `x = y = 4` spans two lines, the second starting with ')'.
// This module mirrors print_node()/print_stmt() exactly: every parse
// function knows the printer's `d` and the indentation it would use, so the
// tree is rebuilt from the printer's own rules, not from guessed indentation.
// One level of indent is two spaces.

const STMT_HEADS = ['If ', 'Switch ', 'For', 'While ', 'DoWhile ', 'Assign ', 'Return ', 'Read ', 'Write '];

function isStmtStart(text) {
  return STMT_HEADS.some((h) => (h === 'For' ? text === 'For' : text.startsWith(h)));
}

class AstParseError extends Error {}

function prepareLines(text) {
  const raw = text.replace(/\r/g, '').split('\n');
  const lines = [];
  for (const r of raw) {
    // Continuation of an AssignExpr( ... \n) printed across lines.
    if (r.startsWith(')') && lines.length) {
      lines[lines.length - 1].text += r;
      continue;
    }
    if (r.trim() === '') continue;
    const indent = r.length - r.trimStart().length;
    lines.push({ indent, text: r.trimStart() });
  }
  return lines;
}

/* ---------------- expression parsing ---------------- */

function tokenizeExpr(s) {
  const toks = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    if ('(),[].='.includes(c)) { toks.push({ t: c }); i++; continue; }
    if (c === '"') {
      // Text literals are printed raw between quotes.
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j++;
      if (j >= s.length) throw new AstParseError('unterminated text literal in AST output');
      toks.push({ t: 'lit', litType: 'text', v: s.slice(i, j + 1) });
      i = j + 1;
      continue;
    }
    if (c === "'") {
      // Character literals are printed as '%c': exactly one raw character.
      if (s[i + 2] !== "'") throw new AstParseError('bad char literal in AST output');
      toks.push({ t: 'lit', litType: 'char', v: s.slice(i, i + 3) });
      i += 3;
      continue;
    }
    const num = /^-?(?:\d+(?:\.\d+)?(?:e[+-]?\d+)?|inf|nan)/i.exec(s.slice(i));
    if (num && /[\d-]/.test(c)) {
      const v = num[0];
      toks.push({ t: 'lit', litType: /[.e]|inf|nan/i.test(v) ? 'real' : 'num', v });
      i += v.length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { toks.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    throw new AstParseError(`unexpected character '${c}' in AST output`);
  }
  return toks;
}

class ExprParser {
  constructor(text, mk) {
    this.toks = tokenizeExpr(text);
    this.i = 0;
    this.mk = mk;
  }
  peek(o = 0) { return this.toks[this.i + o]; }
  next() { return this.toks[this.i++]; }
  eat(t) {
    const tok = this.next();
    if (!tok || tok.t !== t) throw new AstParseError(`expected '${t}' in AST output`);
    return tok;
  }
  ident() {
    const tok = this.next();
    if (!tok || tok.t !== 'id') throw new AstParseError('expected a name in AST output');
    return tok.v;
  }
  done() { return this.i >= this.toks.length; }

  expr() {
    const tok = this.next();
    if (!tok) throw new AstParseError('unexpected end of expression');
    if (tok.t === 'lit') return this.mk.lit(tok.v, tok.litType);
    if (tok.t !== 'id') throw new AstParseError(`unexpected '${tok.t}' in expression`);
    const nxt = this.peek();
    if (!nxt || nxt.t !== '(') {
      if (tok.v === 'yes' || tok.v === 'no') return this.mk.lit(tok.v, 'bool');
      if (tok.v === 'null') return this.mk.lit('null', 'null');
      throw new AstParseError(`unexpected name '${tok.v}' in expression`);
    }
    this.eat('(');
    let node;
    switch (tok.v) {
      case 'Var': {
        node = this.mk.var(this.ident());
        break;
      }
      case 'Index': {
        const name = this.ident();
        this.eat(',');
        node = this.mk.index(name, this.expr());
        break;
      }
      case 'Field': {
        const base = this.ident();
        let idx = null;
        if (this.peek()?.t === '[') {
          this.eat('[');
          idx = this.expr();
          this.eat(']');
        }
        this.eat('.');
        node = this.mk.field(base, idx, this.ident());
        break;
      }
      case 'AssignExpr': {
        const kw = this.ident();
        if (kw !== 'Assign') throw new AstParseError('expected Assign inside AssignExpr');
        const target = this.expr();
        this.eat('=');
        node = this.mk.assignExpr(target, this.expr());
        break;
      }
      case 'Call': {
        const name = this.ident();
        const args = [];
        while (this.peek()?.t === ',') {
          this.eat(',');
          args.push(this.expr());
        }
        node = this.mk.call(name, args);
        break;
      }
      case 'Unary': {
        const code = this.next();
        this.eat(',');
        node = this.mk.unary(Number(code.v), this.expr());
        break;
      }
      case 'Binary': {
        const code = this.next();
        this.eat(',');
        const l = this.expr();
        this.eat(',');
        node = this.mk.binary(Number(code.v), l, this.expr());
        break;
      }
      default:
        throw new AstParseError(`unknown expression form '${tok.v}'`);
    }
    this.eat(')');
    return node;
  }
}

/* ---------------- tree building ---------------- */

export function opSymbol(code) {
  return OPERATOR_CODES[code] ?? `op${code}`;
}
export function typeName(code) {
  return TYPE_NAMES[code] ?? `type${code}`;
}

// Precedence used only to decide where to print parentheses in the
// readable one-line rendering of an expression.
const PREC = { '||': 1, '&&': 2, '>': 3, '<': 3, '>=': 3, '<=': 3, '==': 3, '!=': 3, '+': 4, '-': 4, '*': 5, '/': 5, '%': 5 };

function makeFactory() {
  let nextId = 0;
  const node = (props) => ({ id: nextId++, children: [], ...props });
  const mk = {
    node,
    lit: (v, litType) => node({ kind: 'lit', label: v, litType, src: v, prec: 9 }),
    var: (name) => node({ kind: 'var', label: name, src: name, prec: 9 }),
    index: (name, idx) =>
      node({ kind: 'index', label: `${name}[ ]`, src: `${name}[${idx.src}]`, prec: 9, children: [mk.var(name), idx] }),
    field: (base, idx, fieldName) => {
      const baseNode = idx ? mk.index(base, idx) : mk.var(base);
      return node({
        kind: 'field',
        label: `.${fieldName}`,
        src: `${baseNode.src}.${fieldName}`,
        prec: 9,
        children: [baseNode],
      });
    },
    call: (name, args) =>
      node({ kind: 'call', label: `${name}( )`, src: `${name}(${args.map((a) => a.src).join(', ')})`, prec: 9, children: args }),
    unary: (code, operand) => {
      const sym = opSymbol(code);
      const inner = operand.prec < 8 ? `(${operand.src})` : operand.src;
      return node({ kind: 'op', opKind: 'unary', label: sym, src: `${sym}${inner}`, prec: 8, children: [operand] });
    },
    binary: (code, l, r) => {
      const sym = opSymbol(code);
      const p = PREC[sym] ?? 0;
      const ls = l.prec < p ? `(${l.src})` : l.src;
      const rs = r.prec <= p ? `(${r.src})` : r.src;
      return node({ kind: 'op', opKind: 'binary', label: sym, src: `${ls} ${sym} ${rs}`, prec: p, children: [l, r] });
    },
    assignExpr: (target, value) =>
      node({ kind: 'assign', label: '=', src: `${target.src} = ${value.src}`, prec: 0, children: [target, value] }),
    role: (role, children) => node({ kind: 'role', label: role, children }),
  };
  return mk;
}

class LineCursor {
  constructor(lines) {
    this.lines = lines;
    this.i = 0;
  }
  peek(o = 0) { return this.lines[this.i + o]; }
  next() { return this.lines[this.i++]; }
  eof() { return this.i >= this.lines.length; }
}

function loc(line, col) {
  return { line: Number(line), col: Number(col) };
}

export function parseAst(text) {
  const mk = makeFactory();
  const cur = new LineCursor(prepareLines(text || ''));
  const sp = (levels) => levels * 2;
  const expr = (s) => {
    const p = new ExprParser(s, mk);
    const e = p.expr();
    if (!p.done()) throw new AstParseError('trailing text after expression');
    return e;
  };

  function parseEventLit(d) {
    const head = cur.next(); // "EventLit"
    if (!head || head.text !== 'EventLit') throw new AstParseError('expected EventLit');
    const fields = [];
    while (!cur.eof() && cur.peek().indent === sp(d + 1) && cur.peek().text.startsWith('FieldInit ')) {
      const m = /^FieldInit (\S+): (.*)$/.exec(cur.next().text);
      if (!m) throw new AstParseError('bad FieldInit line');
      const v = expr(m[2]);
      fields.push(mk.node({ kind: 'fieldinit', label: `${m[1]}:`, src: `${m[1]}: ${v.src}`, children: [v] }));
    }
    const src = `{ ${fields.map((f) => f.src).join(', ')} }`;
    return mk.node({ kind: 'eventlit', label: 'event literal', src, children: fields });
  }

  function parseVarDecl(d) {
    const line = cur.next();
    const m = /^VarDecl (\S+) type=(\d+) @(\d+):(\d+)(?: length=(\S+))?(?: init=(.*))?$/.exec(line.text);
    if (!m) throw new AstParseError(`bad VarDecl line: ${line.text}`);
    const [, name, type, l, c, length, init] = m;
    const tName = typeName(type);
    const children = [];
    if (init !== undefined) children.push(mk.role('Initializer', [expr(init)]));
    const items = [];
    while (!cur.eof() && cur.peek().indent === sp(d + 1)) {
      const t = cur.peek().text;
      if (t.startsWith('ArrayInit ')) {
        cur.next();
        items.push(expr(t.slice('ArrayInit '.length)));
      } else if (t === 'EventLit') {
        items.push(parseEventLit(d + 1));
      } else break;
    }
    if (items.length) {
      if (length !== undefined) children.push(mk.role(`Elements (${items.length})`, items));
      else children.push(mk.role('Initializer', items));
    }
    return mk.node({
      kind: 'decl',
      label: `${tName} ${name}${length !== undefined ? `[${length}]` : ''}`,
      keyword: 'VarDecl',
      typeName: tName,
      loc: loc(l, c),
      children,
    });
  }

  function parseBlock(d) {
    const line = cur.next();
    const m = /^Block @(\d+):(\d+)$/.exec(line.text);
    if (!m) throw new AstParseError(`expected Block, found: ${line.text}`);
    const items = [];
    for (;;) {
      const p = cur.peek();
      if (!p) break;
      if (p.indent === sp(d + 1) && p.text.startsWith('VarDecl ')) items.push(parseVarDecl(d + 1));
      else if (p.indent === sp(2 * (d + 1)) && isStmtStart(p.text)) items.push(parseStmt(d + 1));
      else if (p.indent === sp(3 * (d + 1)) && p.text.startsWith('Block @')) items.push(parseStmt(d + 1));
      else break;
    }
    return mk.node({ kind: 'block', label: 'Block', keyword: 'Block', loc: loc(m[1], m[2]), children: items });
  }

  // True when the line at offset `o` begins a statement printed by
  // print_stmt(..., d) with no extra prefix.
  function stmtStartsAt(o, d) {
    const p = cur.peek(o);
    if (!p) return false;
    if (p.text.startsWith('Block @')) return p.indent === sp(2 * d);
    return p.indent === sp(d) && isStmtStart(p.text);
  }

  function parseStmt(d) {
    const line = cur.peek();
    if (!line) throw new AstParseError('expected a statement');
    const t = line.text;
    if (t.startsWith('Block @')) return parseBlock(d);
    cur.next();
    if (t.startsWith('If ')) {
      const cond = expr(t.slice(3));
      const children = [mk.role('Condition', [cond]), mk.role('Then', [parseStmt(d + 1)])];
      const p = cur.peek();
      if (p && p.indent === sp(d) && p.text === 'Else') {
        cur.next();
        children.push(mk.role('Else', [parseStmt(d + 1)]));
      }
      return mk.node({ kind: 'stmt', label: 'If', keyword: 'If', src: `if (${cond.src})`, children });
    }
    if (t.startsWith('Switch ')) {
      const subject = expr(t.slice(7));
      const children = [mk.role('Subject', [subject])];
      while (cur.peek() && cur.peek().indent === sp(d + 1) && cur.peek().text.startsWith('Case ')) {
        const lit = expr(cur.next().text.slice(5));
        children.push(mk.node({ kind: 'case', label: `case ${lit.src}`, children: [parseStmt(d + 2)] }));
      }
      if (cur.peek() && cur.peek().indent === sp(d + 1) && cur.peek().text === 'Default') {
        cur.next();
        children.push(mk.node({ kind: 'case', label: 'default', children: [parseStmt(d + 2)] }));
      }
      return mk.node({ kind: 'stmt', label: 'Switch', keyword: 'Switch', src: `switch (${subject.src})`, children });
    }
    if (t === 'For') {
      const children = [];
      if (cur.peek() && !cur.peek().text.startsWith('Condition ')) children.push(mk.role('Init', [parseStmt(d + 1)]));
      const c = cur.next();
      if (!c || !c.text.startsWith('Condition ')) throw new AstParseError('For without Condition');
      const cond = expr(c.text.slice('Condition '.length));
      children.push(mk.role('Condition', [cond]));
      // The step is optional and is an Assign printed at d+1, exactly like
      // an Assign body. It is the step only when another statement (the
      // body) follows at the same depth.
      const p = cur.peek();
      if (p && p.indent === sp(d + 1) && p.text.startsWith('Assign ') && stmtStartsAt(1, d + 1)) {
        children.push(mk.role('Step', [parseStmt(d + 1)]));
      }
      children.push(mk.role('Body', [parseStmt(d + 1)]));
      return mk.node({ kind: 'stmt', label: 'For', keyword: 'For', src: `for (…; ${cond.src}; …)`, children });
    }
    if (t.startsWith('While ') || t.startsWith('DoWhile ')) {
      const isDo = t.startsWith('DoWhile ');
      const cond = expr(t.slice(isDo ? 8 : 6));
      const body = parseStmt(d + 1);
      const label = isDo ? 'DoWhile' : 'While';
      return mk.node({
        kind: 'stmt',
        label,
        keyword: label,
        src: isDo ? `do … while (${cond.src})` : `while (${cond.src})`,
        children: [mk.role('Condition', [cond]), mk.role('Body', [body])],
      });
    }
    if (t.startsWith('Assign ')) {
      const p = new ExprParser(t.slice(7), mk);
      const target = p.expr();
      p.eat('=');
      const value = p.expr();
      return mk.node({ kind: 'stmt', label: 'Assign', keyword: 'Assign', src: `${target.src} = ${value.src}`, children: [target, value] });
    }
    for (const kw of ['Return', 'Read', 'Write']) {
      if (t.startsWith(`${kw} `)) {
        const e = expr(t.slice(kw.length + 1));
        return mk.node({ kind: 'stmt', label: kw, keyword: kw, src: `${kw.toLowerCase()} ${e.src}`, children: [e] });
      }
    }
    throw new AstParseError(`unknown statement: ${t}`);
  }

  function parseFunDecl(d) {
    const line = cur.next();
    const m = /^FunDecl (\S+) return=(\d+) @(\d+):(\d+)$/.exec(line.text);
    if (!m) throw new AstParseError(`bad FunDecl line: ${line.text}`);
    const params = [];
    while (cur.peek() && cur.peek().indent === sp(d + 1) && cur.peek().text.startsWith('Param ')) {
      const pm = /^Param (\S+) type=(\d+)$/.exec(cur.next().text);
      if (!pm) throw new AstParseError('bad Param line');
      params.push(mk.node({ kind: 'param', label: `${typeName(pm[2])} ${pm[1]}` }));
    }
    const children = [];
    if (params.length) children.push(mk.role(`Parameters (${params.length})`, params));
    children.push(parseBlock(d + 1));
    const sig = params.map((p) => p.label).join(', ');
    return mk.node({
      kind: 'function',
      label: `fn ${typeName(m[2])} ${m[1]}(${sig})`,
      keyword: 'FunDecl',
      name: m[1],
      loc: loc(m[3], m[4]),
      children,
    });
  }

  const first = cur.next();
  if (!first) throw new AstParseError('empty AST output');
  const pm = /^Program @(\d+):(\d+)$/.exec(first.text);
  if (!pm) throw new AstParseError('AST output does not start with Program');
  const decls = [];
  while (!cur.eof()) {
    const p = cur.peek();
    if (p.indent !== sp(1)) throw new AstParseError(`unexpected line: ${p.text}`);
    if (p.text.startsWith('VarDecl ')) decls.push(parseVarDecl(1));
    else if (p.text.startsWith('FunDecl ')) decls.push(parseFunDecl(1));
    else throw new AstParseError(`unexpected declaration: ${p.text}`);
  }
  return mk.node({ kind: 'program', label: 'Program', keyword: 'Program', loc: loc(pm[1], pm[2]), children: decls });
}

export function safeParseAst(text) {
  try {
    return { tree: parseAst(text), error: null };
  } catch (e) {
    return { tree: null, error: e instanceof AstParseError ? e.message : String(e) };
  }
}

export function countNodes(node) {
  if (!node) return 0;
  let n = node.kind === 'role' ? 0 : 1;
  for (const c of node.children) n += countNodes(c);
  return n;
}

export function treeDepth(node) {
  if (!node) return 0;
  let best = 0;
  for (const c of node.children) best = Math.max(best, treeDepth(c));
  return best + (node.kind === 'role' ? 0 : 1);
}

// Collect ids of every node up to a given depth, for "expand to level".
export function idsToDepth(node, depth, acc = new Set(), level = 0) {
  if (!node) return acc;
  if (level < depth) acc.add(node.id);
  const next = node.kind === 'role' ? level : level + 1;
  for (const c of node.children) idsToDepth(c, depth, acc, next);
  return acc;
}
