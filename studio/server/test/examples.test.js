// Runs every program in tests/ through the same code the API uses and
// checks it against the documented oracles. Needs the compiler built
// (`make` in the repository root). Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadExamples } from '../src/examples.js';
import { runAll } from '../src/pipeline.js';
import { runTrace } from '../src/runner.js';
import { compilerExists, COMPILER, LIMITS } from '../src/config.js';

test('compiler binary exists', () => {
  assert.ok(compilerExists(), `build the compiler first: ${COMPILER.path} not found`);
});

const examples = await loadExamples();

test('tests/ examples are found', () => {
  assert.ok(examples.length >= 10, `only ${examples.length} examples found`);
});

for (const ex of examples) {
  test(`example ${ex.file}`, async () => {
    const r = await runAll(ex.source, ex.stdin || '');
    if (ex.expectedOutput !== null) {
      assert.equal(r.failedPhase, null, `unexpected failure in ${r.failedPhase}: ${JSON.stringify(r.errors)}`);
      assert.equal(r.stages.run.stdout, ex.expectedOutput);
      assert.equal(r.stages.run.exitCode, 0);
      assert.ok(r.phases.every((p) => p.status === 'pass'));
    }
    if (ex.expectedErrorPhase) {
      assert.ok(r.errors.length > 0, 'expected a diagnostic');
      assert.equal(r.errors[0].phase, ex.expectedErrorPhase);
      const expectedFailing = { lexical: 'lexer', syntax: 'parser', semantic: 'semantic', runtime: 'vm' }[ex.expectedErrorPhase];
      assert.equal(r.failedPhase, expectedFailing);
      const idx = r.phases.findIndex((p) => p.id === expectedFailing);
      assert.ok(r.phases.slice(idx + 1).every((p) => p.status === 'skipped'), 'later phases must be skipped');
    }
  });
}

test('sample_all with input 42 ends with 42', async () => {
  const ex = examples.find((e) => e.id === 'sample_all');
  if (!ex) return;
  const r = await runAll(ex.source, '42');
  const lines = r.stages.run.stdout.trim().split('\n');
  assert.equal(lines.at(-1), '42');
});

test('runtime error is reported in the VM phase', async () => {
  const r = await runAll('fn num main() {\n  num a = 0;\n  write 10 / a;\n  return 0;\n}\n');
  assert.equal(r.failedPhase, 'vm');
  assert.deepEqual(r.errors[0], { line: 3, col: 12, phase: 'runtime', message: 'division by zero', stage: 'run' });
});

test('lexical error stops the pipeline at the lexer', async () => {
  const r = await runAll('fn num main() { num a = 1 @ 2; return 0; }');
  assert.equal(r.failedPhase, 'lexer');
  assert.equal(r.errors[0].phase, 'lexical');
  assert.ok(r.phases.slice(1).every((p) => p.status === 'skipped'));
});

test('stdin is passed to read', async () => {
  const r = await runTrace('run', 'fn num main() { num n; read n; write n * 2; return 0; }', '21');
  assert.equal(r.stdout, '42\n');
});

test('temp path is hidden in diagnostics', async () => {
  const r = await runTrace('ast', 'fn num main( { }');
  assert.match(r.stderr, /^main\.lang:1:/);
});

test('an endless loop is stopped by the timeout', { timeout: LIMITS.timeoutMs + 5000 }, async () => {
  const r = await runTrace('run', 'fn num main() { num i = 0; while (yes) { i = i + 1; } return 0; }');
  assert.equal(r.timedOut, true);
  assert.notEqual(r.exitCode, 0);
});

test('endless output is cut at the size limit', { timeout: LIMITS.timeoutMs + 5000 }, async () => {
  const r = await runTrace('run', 'fn num main() { while (yes) { write 123456789; } return 0; }');
  assert.ok(r.truncated || r.timedOut);
  assert.ok(Buffer.byteLength(r.stdout) <= LIMITS.maxStdoutBytes);
});
