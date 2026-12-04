# TRACE

TRACE is a small, statically typed, imperative language for offline inspection of a supplied system-event log. A program uses ordinary declarations, expressions, conditions, loops, functions, and arrays. One extra type, `event`, is a fixed immutable record:

| Field | Type |
| --- | --- |
| `id` | `num` |
| `seq` | `num` |
| `pid` | `num` |
| `parent` | `num` |
| `op` | `text` |
| `target` | `text` |

Field names are identifiers, not keywords. The other types are `num`, `real`, `char`, `text`, and `bool`. TRACE does not monitor a live system, and it is not an intrusion detector.

The language is specified in `docs/language-spec.md`. The approved choices are in `docs/V1.md`.

## Compiler

One driver, `trace`, is the intended pipeline:

```text
source -> tokens -> AST -> types -> three-address code -> optimized TAC -> bytecode -> virtual machine
```

Flex is the lexer. Bison is the parser. The target is a custom machine with eight registers. Those choices are in `docs/INTEGRATION_CONTRACT.md` and `docs/VM_SPEC.md`.

| Stage | State |
| --- | --- |
| Language specification, v1.1 | Written |
| Lexer (`custom.l`, `--tokens`) | Implemented and covered by `make test` |
| Parser and AST (`custom.y`, `--ast`) | Implemented |
| Semantic analysis, TAC, optimizer, VM | Implemented. `--tac`, `--opt`, `--asm`, and `--run` |

`--run` executes the program. `tests/01_precedence.lang` prints `1`, `tests/02_investigate.lang` prints `2`, and `tests/03_events.lang` prints `3`.

## Build and test

From this directory, with Flex, Bison, and GCC:

```text
make
make test
./trace --tokens tests/03_events.lang
```

`make clean` removes `trace` and the Flex/Bison output. Those generated files are gitignored.

`make test` checks token streams, lexical errors, a parse of the acceptance program, the syntax and semantic failures, and the run oracles.

## Example

`tests/03_events.lang` is a whole program. The fragment the lexer is tested on is:

```text
event log[3] = {
  { id: 1, seq: 1, pid: 10, parent: 1, op: "spawn", target: "shell" },
  { id: 2, seq: 2, pid: 20, parent: 10, op: "spawn", target: "helper" },
  { id: 3, seq: 3, pid: 20, parent: 10, op: "write", target: "/tmp/x" }
};

for (i = 0; i < 3; i = i + 1) {
  if (log[i].op == "write" && log[i].parent == 10) {
    write log[i].id;
  }
}
```

`./trace --run tests/03_events.lang` prints `3`.

## Layout

| Path | Role |
| --- | --- |
| `custom.l`, `trace_lex.h` | Lexer |
| `custom.y`, `ast.h`, `ast.c` | Parser and AST |
| `sem.c`, `tac.c` | Types and three-address code |
| `opt.c`, `vm.c` | Optimizer and virtual machine |
| `main.c` | Flag dispatch |
| `docs/` | Language and phase specifications |
| `docs/LEXER_TO_PARSER_HANDOFF.md` | What the parser must consume |
| `tests/` | Programs and the lexer regression suite |
| `Makefile` | `make`, `make test`, `make clean` |

The documents assign files to Teammate 1 (lexer), Teammate 2 (parser, then semantic analysis and three-address code), and Teammate 3 (optimizer and virtual machine). `docs/language-spec.md` still describes Phases 4 and 5 as Teammate 2's and does not itself say who writes the grammar. `docs/INTEGRATION_CONTRACT.md` is the later handoff: Teammate 2 writes the grammar.
