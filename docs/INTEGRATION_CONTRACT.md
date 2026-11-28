# TRACE integration contract

One executable, `trace`, built from this repository. The phases are function calls in one process. They pass structs, not temporary files. A dump flag prints a phase. It does not change the structs the next phase receives.

```text
source -> tokens -> AST -> annotated AST -> TAC -> optimized TAC -> bytecode -> VM
```

| Flag | Stops after | Owner of the code that runs |
| --- | --- | --- |
| `--tokens` | lexer | Teammate 1. Implemented. |
| `--ast` | parser | Teammate 2. Not built. |
| (none of the dump flags, parse only) | parser accepts or reports `syntax` | Teammate 2 |
| `--tac` | TAC | Teammate 2 |
| `--opt` | optimizer | Teammate 3 |
| `--asm` | bytecode and the cost total | Teammate 3 |
| `--run` | virtual machine | Teammate 3 |

Semantic errors are printed on the way to `--tac` and `--run`. The parser does not call the semantic pass for `--tokens` or `--ast`.

`--tokens` is implemented. It prints one token per line, `line:col NAME spelling`, and lexical errors on stderr as `file:line:col: lexical: message`. Exit status is `0` when the file opens and no lexical error occurs. `--ast`, `--tac`, `--opt`, `--asm`, and `--run` are specified here and are not built yet; the driver reports that and exits `2`. The token contract for Teammate 2 is `docs/LEXER_TO_PARSER_HANDOFF.md`.

## Files

| File | Owner | Contents |
| --- | --- | --- |
| `custom.l` | Teammate 1 | Flex rules, in the order at the bottom of `language-spec.md` |
| `custom.y` | shared | `%union` and `%token` are the lexer contract. Teammate 2 replaces the placeholder grammar below that list |
| `trace_lex.h` | Teammate 1 | `trace_lexer_open`, `trace_lexer_errors`, `yylex` |
| `ast.h`, `ast.c` | Teammate 2 | The nodes in `AST_SPEC.md`. Not created yet. |
| `sem.c` | Teammate 2 | `SEMANTIC_RULES.md` |
| `tac.c` | Teammate 2 | `TAC_SPEC.md` |
| `opt.c` | Teammate 3 | `OPTIMIZER_SPEC.md` |
| `vm.c` | Teammate 3 | `VM_SPEC.md`, allocator and interpreter |
| `main.c` | shared | Opens the file, dispatches the flags |
| `Makefile` | Teammate 1 | `bison -d` emits the token header, Flex emits the lexer, then compile. The lexer-only `trace` does not link `custom.tab.c` |

`bison -v` writes `custom.output`. That file is for the parsing-techniques pack. It is not an input to Teammate 2.

## Handoff to the parser

The earlier note assigned the parser to Teammate 1 and an AST dump to the Saturday bundle. The lexer is now the completed front of that bundle, and the grammar belongs to Teammate 2. Details are `docs/LEXER_TO_PARSER_HANDOFF.md`.

Teammate 1 provides:

- the documents in `docs/V1.md`, including `docs/LEXER_TO_PARSER_HANDOFF.md`
- `custom.l`, `custom.y` (token contract and a placeholder rule), `trace_lex.h`, `main.c`, `Makefile`
- `tests/00_acceptance.lang`, `tests/01_precedence.lang`, `tests/02_investigate.lang`, `tests/03_events.lang`, and `tests/lex/`
- `./trace --tokens` on those programs

Teammate 2 writes the grammar in `custom.y`, the AST constructors, and `--ast`. Node kinds stay the ones in `AST_SPEC.md`. `sem.c` and `tac.c` stay the next phase after the tree exists. There is no AST dump in this handoff, because there is no parser yet.

Teammate 3 does not need the AST. The input is the TAC list from `tac.c`.

## Error lines

Every phase uses the same shape.

```text
file:line:col: lexical: message
file:line:col: syntax: message
file:line:col: semantic: message
file:line:col: runtime: message
```

The lexer is the phase that knows the column. The parser uses the column of the current token. Semantic errors use the column stored on the node, which the parser copied from the token.

## What is already frozen

Keywords, the grammar, the node kinds, the type rules, the TAC opcodes, the optimizer order, and the virtual machine. A change to any of those is a change to this contract, not a local edit inside one phase.
