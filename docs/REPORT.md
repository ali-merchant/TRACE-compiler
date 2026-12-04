# TRACE compiler report

1 Dec 2026. Repository `https://github.com/ali-merchant/TRACE-compiler.git`. All of this work is in `/home/fedoralab/Desktop/CC/CCProject`. The old Flex/Bison labs in `/home/fedoralab/Desktop/CC/CC_CP` were not changed.

## Where the code is

`CC_CP` is the earlier coursework: `e/p230634_CC_Cp_7D` and `Completed/`. Those files were last edited on 7 Nov 2026. This compiler does not live there.

`CCProject` is the TRACE compiler. Local `main` has the parser merge. The later phases are in the working tree of that same folder.

## Git

| Commit | Author | What |
| --- | --- | --- |
| `f73b83a` | ali-merchant | Lexer, tests, docs. This is `origin/main`. |
| `967f29f`, `83c5aab` | Maryam1318 | AST and the parser, from `parser-ast`. |
| `44ef5a7` | ali-merchant | Merge of `parser-ast` into local `main`. |

Local `main` is 3 commits ahead of `origin/main`. Nothing has been pushed. These files are written and tested, and they are not committed yet: `sem.c`, `tac.c`, `opt.c`, `vm.c`, their headers, `tests/12` through `tests/16`, and the status edits in `main.c`, the Makefile, and the docs.

## What runs

`make test` passes. Bison reports no conflicts. `./trace --run` prints:

| Program | Output |
| --- | --- |
| `tests/01_precedence.lang` | `1` |
| `tests/02_investigate.lang` | `2` |
| `tests/03_events.lang` | `3` |
| `tests/parser_calls.lang` | `0`, `7`, `3` |

`tests/11_syntax.lang` is a syntax error. `tests/12_undeclared.lang` through `tests/15_call.lang` are semantic errors. `tests/00_acceptance.lang` parses and is not run, because it calls `read`.

`--asm` prints a cost and `peephole: deleted mov R0, R0`. The three oracle costs are 57, 128, and 163.

On `tests/01_precedence.lang`, constant folding turns `2 * 3` into `6`. Constant propagation, copy propagation, and dead-code elimination then rewrite that temporary. The program still prints `1`.

## What is left

Commit the uncommitted phases in this folder, then push if the partner should see them.

The virtual machine stores every name in memory and uses `R0`–`R3` as scratch. The spec asks for first-free allocation into `R0`–`R7`. The oracles still match. The basic-block pass does not keep a control-flow graph. One paragraph in `docs/INTEGRATION_CONTRACT.md` still says the parser does not exist; the grammar that runs is `custom.y`.
