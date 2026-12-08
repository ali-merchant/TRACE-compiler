// Shared constants for TRACE Studio. Everything here is taken from the
// compiler's own docs (language-spec.md, VM_SPEC.md) and from what the
// `trace` binary actually prints. Nothing here changes compiler behaviour.

// --ast prints Bison token numbers for operators.
export const OPERATOR_CODES = {
  283: '+',
  284: '-',
  285: '*',
  286: '/',
  287: '%',
  288: '>',
  289: '<',
  290: '>=',
  291: '<=',
  292: '==',
  293: '!=',
  294: '&&',
  295: '||',
  296: '!',
};

// --ast prints types as numbers.
export const TYPE_NAMES = {
  0: 'num',
  1: 'real',
  2: 'char',
  3: 'text',
  4: 'bool',
  5: 'event',
};

export const KEYWORDS = [
  'fn', 'if', 'else', 'switch', 'case', 'default', 'for', 'while', 'do',
  'return', 'read', 'write',
];
export const TYPE_KEYWORDS = ['num', 'real', 'char', 'text', 'bool', 'event'];
export const BOOL_LITERALS = ['yes', 'no'];
export const EVENT_FIELDS = ['id', 'seq', 'pid', 'parent', 'op', 'target'];

// Token names printed by --tokens, grouped for colour coding.
export const TOKEN_CATEGORIES = {
  type: ['NUM', 'REAL', 'CHAR', 'TEXT', 'BOOL', 'EVENT'],
  keyword: ['IF', 'ELSE', 'SWITCH', 'CASE', 'DEFAULT', 'FOR', 'WHILE', 'DO', 'FN', 'RETURN', 'READ', 'WRITE'],
  boolean: ['YES', 'NO'],
  identifier: ['IDENT'],
  number: ['INT_LIT', 'REAL_LIT'],
  string: ['CHAR_LIT', 'TEXT_LIT'],
  operator: ['PLUS', 'MINUS', 'STAR', 'SLASH', 'PERCENT', 'GT', 'LT', 'GE', 'LE', 'EQ', 'NE', 'AND', 'OR', 'NOT', 'ASSIGN'],
  punctuation: ['LPAREN', 'RPAREN', 'LBRACK', 'RBRACK', 'LBRACE', 'RBRACE', 'SEMI', 'COMMA', 'COLON', 'DOT'],
};

export function tokenCategory(name) {
  for (const [cat, names] of Object.entries(TOKEN_CATEGORIES)) {
    if (names.includes(name)) return cat;
  }
  return 'other';
}

// Instruction costs from the table in docs/VM_SPEC.md.
// Labels (name: and @name:) cost 0.
export const ASM_COSTS = {
  mov: 1,
  movi: 1,
  load: 3,
  store: 3,
  aload: 3,
  astore: 3,
  add: 1,
  sub: 1,
  mul: 2,
  div: 3,
  mod: 3,
  neg: 1,
  not: 1,
  cmp: 1, // every cmp.<op>
  jmp: 1,
  jz: 1,
  param: 1,
  call: 2,
  ret: 1,
  read: 3,
  write: 3,
  halt: 1,
};

export function asmCost(mnemonic) {
  if (!mnemonic) return 0;
  const base = mnemonic.startsWith('cmp.') ? 'cmp' : mnemonic;
  return Object.prototype.hasOwnProperty.call(ASM_COSTS, base) ? ASM_COSTS[base] : null;
}

// Instruction families used for the distribution chart.
export const ASM_FAMILIES = {
  memory: ['load', 'store', 'aload', 'astore'],
  move: ['mov', 'movi'],
  arithmetic: ['add', 'sub', 'mul', 'div', 'mod', 'neg', 'not'],
  compare: ['cmp'],
  control: ['jmp', 'jz', 'call', 'ret', 'halt', 'param'],
  io: ['read', 'write'],
};

export function asmFamily(mnemonic) {
  const base = mnemonic.startsWith('cmp.') ? 'cmp' : mnemonic;
  for (const [fam, list] of Object.entries(ASM_FAMILIES)) {
    if (list.includes(base)) return fam;
  }
  return 'other';
}

// The seven phases of the compiler, in pipeline order. `flag` is the CLI
// flag whose process result decides the phase. Semantic analysis has no
// flag of its own: it runs inside `--tac` (and every later flag).
export const PHASES = [
  { id: 'lexer', name: 'Lexer', flag: 'tokens', tab: 'tokens', errorPhase: 'lexical' },
  { id: 'parser', name: 'Parser', flag: 'ast', tab: 'ast', errorPhase: 'syntax' },
  { id: 'semantic', name: 'Semantic', flag: 'tac', tab: 'tac', errorPhase: 'semantic' },
  { id: 'tac', name: 'TAC', flag: 'tac', tab: 'tac', errorPhase: null },
  { id: 'optimizer', name: 'Optimizer', flag: 'opt', tab: 'opt', errorPhase: null },
  { id: 'bytecode', name: 'Bytecode', flag: 'asm', tab: 'asm', errorPhase: null },
  { id: 'vm', name: 'VM', flag: 'run', tab: 'run', errorPhase: 'runtime' },
];

export const STAGES = ['tokens', 'ast', 'tac', 'opt', 'asm', 'run'];

// The optimizer passes in the order opt.c runs them. "basic blocks" is a
// null pass: the compiler prints the list twice without rewriting it.
export const OPT_PASSES = [
  'basic blocks',
  'constant folding',
  'constant propagation',
  'copy propagation',
  'common subexpressions',
  'dead code',
  'loop-invariant code',
  'peephole',
];
