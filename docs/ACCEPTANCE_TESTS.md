# TRACE acceptance tests

Programs are in `tests/`. `make test` runs `sh tests/lex/check.sh`. That script checks token streams and lexical errors, parses the programs below, rejects the syntax and semantic failures, runs the oracles, and checks that `--asm` prints a `cost` line.

`01_precedence.lang` prints `1`, `02_investigate.lang` prints `2`, and `03_events.lang` prints `3`.

| File | Phase | Intended check |
| --- | --- | --- |
| `00_acceptance.lang` | parse | Every mandatory construct, in one program. Also the investigation names. |
| `01_precedence.lang` | parse, then TAC | `n + 1 - 2 * 3 / 1 % 2` is `(n + 1) - (((2 * 3) / 1) % 2)`. With `n` starting at `0`, the written value is `1`. |
| `02_investigate.lang` | run | Events `12 45 90 23 88`, threshold `80`. Writes `2` and nothing else. |
| `03_events.lang` | run | Three event records. The write whose parent is 10 is event `3`. The output is `3`. |

`00_acceptance.lang` is the syntax sample. It calls `read` and it writes more than the hit count, so it is not the runtime oracle. `02_investigate.lang` is the oracle. The hit count stays `2` through `bound` only in `00`, where `bound(0, 10, 2)` returns `2`; `02` has no call and writes the count directly.

## Failure programs

`11_syntax.lang` is in the tree. The lexer accepts it. The parser rejects it. `12_undeclared.lang`, `13_redeclare.lang`, `14_types.lang`, and `15_call.lang` fail in semantic analysis. There is no `10_lex.lang`. Unterminated literals are covered by `tests/lex/err/`.

The comments in those files describe the fault. They do not give a line number. The diagnostic is reported on the construct the comment describes.

| File | Phase | Fault |
| --- | --- | --- |
| `11_syntax.lang` | syntax | an `if` with the condition's `)` missing. The lexer accepts it. The parser rejects it. |
| `12_undeclared.lang` | semantic | a use of `missing` |
| `13_redeclare.lang` | semantic | two `num x` in the same block |
| `14_types.lang` | semantic | `num n = yes;` |
| `15_call.lang` | semantic | a call with the wrong argument count |

`make test` also parses `tests/parser_calls.lang` and rejects `tests/parser_syntax_cleanup.lang`. `--run tests/parser_calls.lang` prints `0`, `7`, and `3`. `--run tests/16_runtime.lang` executes the runtime sample, including a call, a chained assignment, and an event.

## Commands

```text
./trace --tokens tests/00_acceptance.lang
./trace --tokens tests/03_events.lang
./trace --ast tests/00_acceptance.lang
./trace --tac tests/02_investigate.lang
./trace --opt tests/01_precedence.lang
./trace --asm tests/02_investigate.lang
./trace --run tests/02_investigate.lang
```

`--run` on `02_investigate.lang` prints `2` and a newline. The process exit status is `0`.
