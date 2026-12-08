// Parser tests against output captured from the real `trace` binary.
// Run with: npm test (in studio/client). No browser or server needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseTokens } from '../src/lib/tokens.js';
import { parseAst, countNodes } from '../src/lib/ast.js';
import { parseTac, groupTacByFunction, estimateProgramCost } from '../src/lib/tac.js';
import { parseOpt } from '../src/lib/opt.js';
import { parseAsm } from '../src/lib/asm.js';
import { parseErrors } from '../src/lib/errors.js';

const fx = (name) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('tokens: line, col, type and value', () => {
  const t = parseTokens(fx('03_events.tokens.txt'));
  assert.deepEqual(t[0], { index: 0, line: 3, col: 1, type: 'FN', value: 'fn', category: 'keyword' });
  assert.ok(t.some((x) => x.type === 'TEXT_LIT' && x.value === '"/tmp/x"'));
});

test('ast: operator codes and types become readable', () => {
  const tree = parseAst(fx('16_runtime.ast.txt'));
  const fact = tree.children.find((c) => c.name === 'fact');
  assert.equal(fact.label, 'fn num fact(num n)');
  const srcs = [];
  (function walk(n) { if (n.src) srcs.push(n.src); n.children.forEach(walk); })(tree);
  assert.ok(srcs.includes('n * fact(n - 1)'));
  assert.ok(srcs.includes('x = y = 4'));
  assert.ok(srcs.includes('write !flag'));
});

test('ast: nested switch, for variants, dangling else', () => {
  const tree = parseAst(fx('stress.ast.txt'));
  assert.equal(countNodes(tree), 212);
});

test('tac: functions with no qualified names are still grouped', () => {
  const groups = groupTacByFunction(parseTac(fx('parser_calls.tac.txt')), ['zero', 'one', 'many', 'main']);
  assert.deepEqual(groups.map((g) => [g.name, g.lines.length]), [['zero', 1], ['one', 1], ['many', 2], ['main', 12]]);
});

test('opt: 8 headings, summaries and counts', () => {
  const o = parseOpt(fx('16_runtime.opt.txt'));
  assert.equal(o.passes.length, 8);
  assert.equal(o.countInitial, 59);
  assert.equal(o.countFinal, 56);
  assert.equal(o.passes.find((p) => p.name === 'dead code').summary.removed, 3);
});

test('asm: per-instruction costs sum to the reported cost', () => {
  for (const t of ['16_runtime', 'parser_calls', '03_events']) {
    const a = parseAsm(fx(`${t}.asm.txt`));
    assert.equal(a.computedCost, a.reportedCost, t);
  }
});

test('cost estimator reproduces the real cost from optimized TAC', () => {
  for (const t of ['16_runtime', 'parser_calls', '03_events']) {
    const a = parseAsm(fx(`${t}.asm.txt`));
    const fin = parseTac(parseOpt(fx(`${t}.opt.txt`)).final.join('\n'));
    const est = estimateProgramCost(fin);
    assert.equal(est.cost, a.reportedCost, t);
    assert.equal(est.count, a.instructionCount, t);
  }
});

test('errors: Windows paths and phases', () => {
  const e = parseErrors('C:\\tmp\\main.lang:3:11: syntax: syntax error, unexpected LBRACE\n');
  assert.deepEqual(e[0], { file: 'C:\\tmp\\main.lang', line: 3, col: 11, phase: 'syntax', message: 'syntax error, unexpected LBRACE' });
});
