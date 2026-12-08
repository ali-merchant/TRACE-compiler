# TRACE Studio

A web UI around the TRACE compiler. It does not change or reimplement the compiler: the server writes your program to a temporary file and runs the real `trace` binary (`--tokens`, `--ast`, `--tac`, `--opt`, `--asm`, `--run`), and the browser turns that output into tables, trees, diffs and charts.

```text
studio/
├── package.json          one npm install for both apps; `npm run dev` starts both
├── server/               Node + Express API (port 5174)
│   ├── src/index.js      routes: /api/health, /api/examples, /api/compile, /api/compile/all
│   ├── src/runner.js     spawns `trace` (args array, timeout, output cap, temp files)
│   ├── src/pipeline.js   runs the 6 flags in order -> 7 phase statuses
│   ├── src/examples.js   programs in ../tests with their documented results
│   └── test/             `npm test`: every example against its oracle
└── client/               React + Vite + Tailwind + CodeMirror (port 5173)
    ├── src/lib/          parsers for each output format (no React; tested in Node)
    ├── src/components/   editor, pipeline, tabs, drawers
    └── test/             `npm test`: parsers against captured compiler output
```

## Requirements

| Tool | Version | Used for |
| --- | --- | --- |
| gcc, make, flex, bison | any recent | building `trace` |
| Node.js | 20.19+ or 22.12+ (22 LTS recommended) | server and Vite 7 |
| npm | comes with Node | installing packages |

On Windows, use WSL (Ubuntu). The compiler is a Linux program and the simplest setup runs everything inside WSL.

## Run it locally

### Windows (WSL), recommended

1. Install WSL and Ubuntu once, from PowerShell as administrator, then restart:
   ```powershell
   wsl --install -d Ubuntu
   ```
2. Open the **Ubuntu** app and install the build tools:
   ```bash
   sudo apt update
   sudo apt install -y build-essential flex bison
   ```
3. Install Node 22 inside Ubuntu (the apt `nodejs` package is too old):
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt install -y nodejs
   node -v     # must print v22.x
   ```
4. Go to the project. Your Windows drive is under `/mnt/c`:
   ```bash
   cd /mnt/c/Users/<you>/TRACE-compiler-1
   git checkout ui-development
   ```
5. Build the compiler and check it:
   ```bash
   make
   ./trace --run tests/01_precedence.lang     # prints 1
   ```
6. Install the Studio's packages (run this inside WSL, not in PowerShell, so the native packages match Linux):
   ```bash
   cd studio
   npm install
   ```
7. Start both servers:
   ```bash
   npm run dev
   ```
8. Open <http://localhost:5173> in your Windows browser. WSL forwards localhost automatically.

Keeping the project under `/mnt/c` works but `npm install` is slow there. For speed you can clone into your WSL home (`~/TRACE-compiler-1`) instead; the steps are the same.

### Linux or macOS

```bash
# Ubuntu/Debian
sudo apt install -y build-essential flex bison
# macOS (Xcode command line tools give make and gcc/clang)
xcode-select --install && brew install flex bison node

cd TRACE-compiler-1
git checkout ui-development
make
./trace --run tests/01_precedence.lang     # prints 1
cd studio
npm install
npm run dev                                # open http://localhost:5173
```

On macOS the system `bison` is very old. If `make` fails on `custom.y`, put Homebrew's first: `export PATH="$(brew --prefix bison)/bin:$PATH"`.

### Windows without running Node in WSL (optional, untested)

If you prefer Node on Windows itself: build `trace` inside WSL (steps 1, 2, 4, 5 above), then run `npm install` and `npm run dev` in PowerShell in `studio`. When the server sees `trace` but no `trace.exe` it calls `wsl.exe -e /mnt/c/.../trace ...` and converts the temp file path. Force this with `TRACE_USE_WSL=1`, or point at another binary with `TRACE_BIN`.

## Checking that it works

```bash
cd studio
npm test        # server: runs all of tests/*.lang through the API code; client: parsers
```

The top bar shows **compiler ready** when the server found the binary. If it says **compiler not built**, run `make` in the repository root and restart `npm run dev`.

## Production build

```bash
cd studio
npm run build   # builds client/dist
npm start       # http://localhost:5174 serves the UI and the API together
```

## API

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/health` | | compiler path, whether it exists, limits |
| GET | `/api/examples` | | `tests/*.lang`: id, title, source, `expectedOutput` / `expectedErrorPhase` where documented |
| POST | `/api/compile` | `{ source, stage, stdin }` | `{ stdout, stderr, exitCode, durationMs, errors: [{line, col, phase, message}], timedOut, truncated }` |
| POST | `/api/compile/all` | `{ source, stdin }` | every stage in pipeline order, stopping at the first failure, plus 7 phase statuses |

`stage` is one of `tokens ast tac opt asm run`. Only `run` receives `stdin`.

Safety: the binary is started with `spawn(cmd, [flag, file])` and never through a shell; the source goes into a fresh temp directory that is deleted afterwards; each process is killed after 5 s or 2 MB of output; source is limited to 64 KB and stdin to 16 KB; at most 4 compiler processes run at once; the server listens on 127.0.0.1 only. Limits can be changed with `TRACE_TIMEOUT_MS`, `TRACE_MAX_SOURCE_BYTES`, `TRACE_MAX_STDIN_BYTES`, `TRACE_MAX_OUTPUT_BYTES`, `TRACE_MAX_CONCURRENT`, `PORT`, `HOST`.

## How each view is built

| View | Source of truth | What the Studio adds |
| --- | --- | --- |
| Pipeline | exit codes and `file:line:col: phase:` lines of each flag | phase status; later phases skipped after a failure |
| Tokens | `--tokens` | table, colour by category, filter, click to jump |
| AST | `--ast` | tree rebuilt by mirroring `ast.c`'s printer; operator codes 283–296 and type numbers 0–5 shown as symbols and names |
| TAC | `--tac`, and the last list of `--opt` | grouping by function (inferred from names, since `tac_print` hides `@labels`) |
| Optimizer | the `=== pass ===` / `=== pass after ===` pairs of `--opt` | line diff per pass: removed, added, changed, moved |
| Bytecode | `--asm` | cost per instruction from the VM_SPEC.md table (checked against the `cost N` line), instruction mix, static cost per function |
| Run | `--run` with your stdin | console, exit code, comparison with the documented output |
| Compare | `--tac`, `--opt`, `--asm` | TAC before/after, and an **estimated** unoptimized bytecode cost (see below) |

Phase times are wall-clock times of each `trace` process; each process re-runs the earlier phases, and semantic analysis shares the `--tac` process.

`--asm` always optimizes first, so the compiler never reports an unoptimized cost. The Compare tab estimates it by applying VM_SPEC.md's code-generation rules to the `--tac` list. It shows the estimate only when the same rules give exactly the compiler's real cost and instruction count for the optimized list; otherwise it shows the real cost alone.

The VM has no step or trace mode, so nothing in the Studio animates execution. The bytecode charts are static views of the listing.

## Notes

- `make test` uses `tests/lex/check.sh`. If your Windows checkout gave that file CRLF line endings, `sh` fails with `set: Illegal option -`. Convert it once with `sed -i 's/\r$//' tests/lex/check.sh` (only line endings change) and run `make test` again. The Studio does not need this.
- The editor content, stdin, selected tab and split position are saved in the browser's localStorage.
