import fs from 'node:fs/promises';
import path from 'node:path';
import { TESTS_DIR } from './config.js';

// Descriptions and expected results for the programs in tests/. The
// expected outputs are the oracles from tests/lex/check.sh and
// docs/ACCEPTANCE_TESTS.md; programs without a documented oracle have none.
const META = {
  '01_precedence': {
    title: 'Operator precedence',
    group: 'Programs',
    description: 'n + 1 - 2 * 3 / 1 % 2 parses as (n + 1) - (((2 * 3) / 1) % 2). Writes 1.',
    expectedOutput: '1\n',
  },
  '02_investigate': {
    title: 'Investigate suspicious events',
    group: 'Programs',
    description: 'Counts events above a threshold of 80 (90 and 88). Writes 2.',
    expectedOutput: '2\n',
  },
  '03_events': {
    title: 'Event records',
    group: 'Programs',
    description: 'Finds the write event whose parent is process 10. Writes 3.',
    expectedOutput: '3\n',
  },
  '16_runtime': {
    title: 'Runtime sample',
    group: 'Programs',
    description: 'Recursion, arrays, chained assignment, text concatenation, events, switch and shadowing.',
    expectedOutput: '9\n4\n4\nabc\n2.5\nno\n7\n120\n10\n-3\n4\n8\n0\n',
  },
  parser_calls: {
    title: 'Function calls',
    group: 'Programs',
    description: 'Calls with zero, one and two arguments, including a nested call. Writes 0, 7, 3.',
    expectedOutput: '0\n7\n3\n',
  },
  '00_acceptance': {
    title: 'Acceptance program',
    group: 'Programs',
    description: 'Every construct in the spec in one program. It reads one number from stdin.',
    stdin: '3',
  },
  sample_all: {
    title: 'Everything + read',
    group: 'Programs',
    description: 'Every construct TRACE accepts, then reads a number. With input 42 the last line is 42.',
    stdin: '42',
  },
  '11_syntax': {
    title: 'Syntax error',
    group: 'Error examples',
    description: "An if whose condition is missing ')'. The lexer accepts it; the parser rejects it.",
    expectedErrorPhase: 'syntax',
  },
  '12_undeclared': {
    title: 'Undeclared name',
    group: 'Error examples',
    description: 'A use of `missing`, which is never declared.',
    expectedErrorPhase: 'semantic',
  },
  '13_redeclare': {
    title: 'Redeclaration',
    group: 'Error examples',
    description: 'Two `num x` in the same block.',
    expectedErrorPhase: 'semantic',
  },
  '14_types': {
    title: 'Type mismatch',
    group: 'Error examples',
    description: 'num n = yes; a bool cannot initialize a num.',
    expectedErrorPhase: 'semantic',
  },
  '15_call': {
    title: 'Wrong argument count',
    group: 'Error examples',
    description: 'A one-parameter function called with two arguments.',
    expectedErrorPhase: 'semantic',
  },
  parser_syntax_cleanup: {
    title: 'Syntax error in a call',
    group: 'Error examples',
    description: "A call whose closing ')' is missing.",
    expectedErrorPhase: 'syntax',
  },
};

const GROUP_ORDER = ['Programs', 'Error examples', 'Other files in tests/'];

export async function loadExamples() {
  let entries;
  try {
    entries = await fs.readdir(TESTS_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = entries.filter((e) => e.isFile() && e.name.endsWith('.lang')).map((e) => e.name);
  const examples = [];
  for (const name of files) {
    const id = name.replace(/\.lang$/, '');
    const source = await fs.readFile(path.join(TESTS_DIR, name), 'utf8');
    const meta = META[id] || {
      title: id,
      group: 'Other files in tests/',
      description: 'A program from tests/ with no documented result.',
    };
    examples.push({
      id,
      file: `tests/${name}`,
      source: source.replace(/\r\n/g, '\n'),
      stdin: '',
      expectedOutput: null,
      expectedErrorPhase: null,
      ...meta,
    });
  }
  const knownOrder = Object.keys(META);
  examples.sort((a, b) => {
    const g = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
    if (g) return g;
    const ia = knownOrder.indexOf(a.id);
    const ib = knownOrder.indexOf(b.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.id.localeCompare(b.id);
  });
  return examples;
}
