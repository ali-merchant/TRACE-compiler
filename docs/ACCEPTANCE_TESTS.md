# TRACE acceptance tests

Programs are in `tests/`. A file that exists to be accepted must parse under `language-spec.md` once the parser exists. A file that exists to fail must fail at the phase named here, with a line number.

The driver implements `--tokens` only. `make test` checks that these programs tokenize. It does not parse them and it does not run them. The written values below (`1` for `01_precedence.lang`, `2` for `02_investigate.lang`, `3` for `03_events.lang`) are the specified results for later phases. They have not been observed as program output.

| File | Phase | Intended check |
| --- | --- | --- |
| `00_acceptance.lang` | parse | Every mandatory construct, in one program. Also the investigation names. |
| `01_precedence.lang` | parse, then TAC | `n + 1 - 2 * 3 / 1 % 2` is `(n + 1) - (((2 * 3) / 1) % 2)`. With `n` starting at `0`, the written value is `1`. |
| `02_investigate.lang` | run | Events `12 45 90 23 88`, threshold `80`. Writes `2` and nothing else. |
| `03_events.lang` | lex now; run when the VM exists | Three event records. The write whose parent is 10 is event `3`. The intended output is `3`. |

`00_acceptance.lang` is the syntax sample. It calls `read` and it writes more than the hit count, so it is not the runtime oracle. `02_investigate.lang` is the oracle. The hit count stays `2` through `bound` only in `00`, where `bound(0, 10, 2)` returns `2`; `02` has no call and writes the count directly.

## Failure programs

`11_syntax.lang` is in the tree. The lexer accepts it. The parser must reject it. `10_lex.lang`, `12_undeclared.lang`, `13_redeclare.lang`, `14_types.lang`, and `15_call.lang` are not written yet. Unterminated literals are already covered by `tests/lex/err/`.

One file each is enough. Each one keeps a comment that names the line that must be reported.

| File | Phase | Fault |
| --- | --- | --- |
| `10_lex.lang` | lexical | a character literal that never closes |
| `11_syntax.lang` | syntax | an `if` with the condition's `)` missing. The file exists. The lexer accepts it. The parser must reject it. |
| `12_undeclared.lang` | semantic | a use of `missing` |
| `13_redeclare.lang` | semantic | two `num x` in the same block |
| `14_types.lang` | semantic | `num n = yes;` |
| `15_call.lang` | semantic | a call with the wrong argument count |

## Commands

Once the driver exists:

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
