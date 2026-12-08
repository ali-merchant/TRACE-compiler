import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// studio/server/src -> repository root (where `make` builds ./trace).
export const REPO_ROOT = path.resolve(process.env.TRACE_REPO_ROOT || path.join(here, '..', '..', '..'));
export const TESTS_DIR = path.join(REPO_ROOT, 'tests');
export const CLIENT_DIST = path.resolve(here, '..', '..', 'client', 'dist');

export const PORT = Number(process.env.PORT || 5174);
// Bound to localhost by default: this server runs programs on request.
export const HOST = process.env.HOST || '127.0.0.1';

export const LIMITS = {
  maxSourceBytes: Number(process.env.TRACE_MAX_SOURCE_BYTES || 64 * 1024),
  maxStdinBytes: Number(process.env.TRACE_MAX_STDIN_BYTES || 16 * 1024),
  timeoutMs: Number(process.env.TRACE_TIMEOUT_MS || 5000),
  maxStdoutBytes: Number(process.env.TRACE_MAX_OUTPUT_BYTES || 2 * 1024 * 1024),
  maxStderrBytes: 64 * 1024,
  maxConcurrent: Number(process.env.TRACE_MAX_CONCURRENT || 4),
};

export const STAGES = ['tokens', 'ast', 'tac', 'opt', 'asm', 'run'];

// Converts C:\Users\me\x into /mnt/c/Users/me/x for WSL.
export function toWslPath(p) {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p);
  if (!m) return p.replace(/\\/g, '/');
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
}

// How to invoke the compiler.
//  * Linux, macOS, or Node running inside WSL: <repo>/trace
//  * Native Windows with a trace.exe (MSYS2 build): <repo>\trace.exe
//  * Native Windows with only the Linux binary: wsl.exe -e /mnt/c/.../trace
// TRACE_BIN overrides the binary path; TRACE_USE_WSL=1 or 0 forces the mode.
function resolveCompiler() {
  const isWin = process.platform === 'win32';
  const explicit = process.env.TRACE_BIN ? path.resolve(process.env.TRACE_BIN) : null;
  const linuxBin = explicit || path.join(REPO_ROOT, 'trace');
  const exeBin = explicit || path.join(REPO_ROOT, 'trace.exe');

  let useWsl = false;
  if (process.env.TRACE_USE_WSL === '1') useWsl = true;
  else if (process.env.TRACE_USE_WSL === '0') useWsl = false;
  else if (isWin) useWsl = !fs.existsSync(exeBin) && fs.existsSync(linuxBin);

  if (useWsl) {
    return {
      mode: 'wsl',
      path: linuxBin,
      build: (flag, file) => ({ cmd: 'wsl.exe', args: ['-e', toWslPath(linuxBin), `--${flag}`, toWslPath(file)] }),
    };
  }
  const bin = isWin ? exeBin : linuxBin;
  return {
    mode: 'native',
    path: bin,
    build: (flag, file) => ({ cmd: bin, args: [`--${flag}`, file] }),
  };
}

export const COMPILER = resolveCompiler();

export function compilerExists() {
  try {
    fs.accessSync(COMPILER.path, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}
