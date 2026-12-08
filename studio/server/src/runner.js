import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { COMPILER, LIMITS, STAGES, toWslPath } from './config.js';
import { parseErrors, HttpError } from './errors.js';

// A small semaphore so a burst of requests cannot start dozens of
// compiler processes at once.
let active = 0;
const waiting = [];
async function acquire() {
  if (active < LIMITS.maxConcurrent) {
    active += 1;
    return;
  }
  await new Promise((resolve) => waiting.push(resolve));
  active += 1;
}
function release() {
  active -= 1;
  const next = waiting.shift();
  if (next) next();
}

// The name shown in diagnostics instead of the temporary path.
export const DISPLAY_NAME = 'main.lang';

function replaceAll(text, needle, replacement) {
  if (!needle) return text;
  return text.split(needle).join(replacement);
}

// Runs `trace --<stage> <tempfile>` once.
// The source is written to a fresh temporary directory, the process is
// spawned with an argument array (never a shell string), it is killed after
// LIMITS.timeoutMs or when its output passes the size cap, and the
// directory is removed afterwards.
export async function runTrace(stage, source, stdin = '') {
  if (!STAGES.includes(stage)) throw new HttpError(400, `unknown stage '${stage}'`);
  await acquire();
  let dir;
  try {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trace-studio-'));
    const file = path.join(dir, DISPLAY_NAME);
    await fs.writeFile(file, source, 'utf8');
    const { cmd, args } = COMPILER.build(stage, file);
    const result = await spawnWithLimits(cmd, args, dir, stage === 'run' ? stdin : null);

    // Hide the temporary path from the diagnostics.
    for (const key of ['stdout', 'stderr']) {
      let t = result[key];
      t = replaceAll(t, file, DISPLAY_NAME);
      t = replaceAll(t, toWslPath(file), DISPLAY_NAME);
      result[key] = t;
    }
    return { stage, ...result, errors: parseErrors(result.stderr) };
  } finally {
    release();
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function spawnWithLimits(cmd, args, cwd, stdin) {
  return new Promise((resolve, reject) => {
    const started = process.hrtime.bigint();
    let child;
    try {
      child = spawn(cmd, args, { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
      reject(compilerMissing(err));
      return;
    }

    const out = [];
    const err = [];
    let outBytes = 0;
    let errBytes = 0;
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const kill = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, LIMITS.timeoutMs);

    child.stdout.on('data', (chunk) => {
      if (outBytes >= LIMITS.maxStdoutBytes) return;
      const room = LIMITS.maxStdoutBytes - outBytes;
      if (chunk.length > room) {
        out.push(chunk.subarray(0, room));
        outBytes += room;
        truncated = true;
        kill();
      } else {
        out.push(chunk);
        outBytes += chunk.length;
      }
    });
    child.stderr.on('data', (chunk) => {
      if (errBytes >= LIMITS.maxStderrBytes) return;
      const room = LIMITS.maxStderrBytes - errBytes;
      err.push(chunk.length > room ? chunk.subarray(0, room) : chunk);
      errBytes += Math.min(chunk.length, room);
    });

    // A program that exits before reading all of stdin closes the pipe.
    child.stdin.on('error', () => {});
    if (stdin) child.stdin.end(stdin);
    else child.stdin.end();

    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(compilerMissing(e));
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      resolve({
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        exitCode: code,
        signal: signal || null,
        timedOut,
        truncated,
        durationMs: Math.round(durationMs * 100) / 100,
      });
    });
  });
}

function compilerMissing(e) {
  if (e && e.code === 'ENOENT') {
    return new HttpError(503, 'The trace compiler binary was not found. Build it with `make` in the repository root.', {
      compilerPath: COMPILER.path,
      mode: COMPILER.mode,
    });
  }
  return new HttpError(500, `Could not start the compiler: ${e?.message || e}`);
}
