import { runTrace } from './runner.js';

// The seven phases shown in the UI, mapped to the CLI flag whose process
// decides each one. Semantic analysis has no flag of its own: `--tac` runs
// it first, so the semantic and TAC phases share the `--tac` process.
const PHASES = [
  { id: 'lexer', name: 'Lexer', stage: 'tokens' },
  { id: 'parser', name: 'Parser', stage: 'ast' },
  { id: 'semantic', name: 'Semantic', stage: 'tac' },
  { id: 'tac', name: 'TAC', stage: 'tac' },
  { id: 'optimizer', name: 'Optimizer', stage: 'opt' },
  { id: 'bytecode', name: 'Bytecode', stage: 'asm' },
  { id: 'vm', name: 'VM', stage: 'run' },
];

function failureMessage(r) {
  if (r.timedOut) return 'timed out (the process was stopped)';
  if (r.truncated) return 'output limit reached (the process was stopped)';
  if (r.errors.length) return r.errors[0].message;
  if (r.signal) return `process ended by signal ${r.signal}`;
  return `trace exited with code ${r.exitCode}`;
}

function ok(r) {
  return r.exitCode === 0 && !r.timedOut && !r.truncated;
}

// Runs the stages in pipeline order and stops at the first failure, so the
// later phases are reported as skipped. Each stage is a separate process,
// because the CLI prints one phase per invocation.
export async function runAll(source, stdin = '') {
  const started = Date.now();
  const stages = {};
  const status = {};
  const fail = (id, r, extra = {}) => {
    status[id] = { status: 'fail', durationMs: r.durationMs, error: r.errors[0] || null, message: failureMessage(r), ...extra };
  };
  const pass = (id, r, extra = {}) => {
    status[id] = { status: 'pass', durationMs: r.durationMs, ...extra };
  };

  const order = ['tokens', 'ast', 'tac', 'opt', 'asm', 'run'];
  for (const stage of order) {
    const r = await runTrace(stage, source, stage === 'run' ? stdin : '');
    stages[stage] = r;
    if (stage === 'tokens') {
      if (ok(r)) pass('lexer', r);
      else {
        fail('lexer', r);
        break;
      }
    } else if (stage === 'ast') {
      if (ok(r)) pass('parser', r);
      else {
        fail('parser', r);
        break;
      }
    } else if (stage === 'tac') {
      const shared = { sharedWith: 'tac' };
      if (ok(r)) {
        pass('semantic', r, shared);
        pass('tac', r, shared);
      } else if (r.errors.some((e) => e.phase === 'semantic')) {
        fail('semantic', r, shared);
        break;
      } else {
        // sem.c prints every semantic error it finds, so a failure with no
        // semantic diagnostic happened after the semantic pass.
        pass('semantic', r, shared);
        fail('tac', r, shared);
        break;
      }
    } else if (stage === 'opt') {
      if (ok(r)) pass('optimizer', r);
      else {
        fail('optimizer', r);
        break;
      }
    } else if (stage === 'asm') {
      if (ok(r)) pass('bytecode', r);
      else {
        fail('bytecode', r);
        break;
      }
    } else if (stage === 'run') {
      if (ok(r)) pass('vm', r);
      else fail('vm', r);
    }
  }

  const phases = PHASES.map((p) => ({
    id: p.id,
    name: p.name,
    stage: p.stage,
    ...(status[p.id] || { status: 'skipped', durationMs: null }),
  }));
  const failed = phases.find((p) => p.status === 'fail') || null;

  // Every diagnostic from every stage that ran, without duplicates (later
  // stages repeat the errors of earlier ones).
  const seen = new Set();
  const errors = [];
  for (const stage of order) {
    const r = stages[stage];
    if (!r) continue;
    for (const e of r.errors) {
      const key = `${e.line}:${e.col}:${e.phase}:${e.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      errors.push({ ...e, stage });
    }
  }

  return {
    phases,
    stages,
    errors,
    failedPhase: failed ? failed.id : null,
    totalMs: Date.now() - started,
  };
}
