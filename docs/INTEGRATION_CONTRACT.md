# TRACE integration contract

One executable, `trace`, built from this repository. The phases are function calls in one process. They pass structs, not temporary files. A dump flag prints a phase. It does not change the structs the next phase receives.

```text
source -> tokens -> AST -> annotated AST -> TAC -> optimized TAC -> bytecode -> VM
```

Usage is one flag and one source file. A bad flag, or any other argument count, prints the usage line and exits `2`.

| Flag | Stops after | Owner of the code that runs |
| --- | --- | --- |
| `--tokens` | lexer | Ali. Implemented. |
| `--ast` | parser | Maryam. Implemented. |
| `--tac` | TAC | Maryam |
| `--opt` | optimizer | Haris |
| `--asm` | bytecode and the cost total | Haris |
| `--run` | virtual machine | Haris |

`--tokens` is implemented. It prints one token per line, `line:col NAME spelling`, and lexical errors on stderr as `file:line:col: lexical: message`. Exit status is `0` when the file opens and no lexical error occurs. `--ast`, `--tac`, `--opt`, `--asm`, and `--run` are implemented. A lexical, syntax, semantic, or runtime error exits `1`. The token contract for the parser is `docs/LEXER_TO_PARSER_HANDOFF.md`.

## Pipeline

`main.c` dispatches the flag.

`--tokens` opens the file and calls `trace_lexer_open`, then prints each token from `yylex`. It does not parse. A missing file is `path:1:1: lexical: cannot open file` and exit `1`. The driver exits `1` when `trace_lexer_errors()` is non-zero.

`--ast`, `--tac`, `--opt`, `--asm`, and `--run` open the file, call `trace_lexer_open`, and call `yyparse`. The grammar is `custom.y`. The parser stores the tree in `trace_ast_root`. If the lexer reported an error or `yyparse` returns non-zero, the driver frees any partial tree and exits `1`.

`--ast` prints that tree with `ast_print` and returns. It does not call the semantic pass.

`--tac`, `--opt`, `--asm`, and `--run` call `sem_analyze`. Semantic errors are printed there, and the driver exits `1`. On success, `tac_lower` builds three-address code and the AST is freed. `--tac` prints that list and returns.

`--opt`, `--asm`, and `--run` then call `opt_run`. Only `--opt` asks the optimizer to print each pass; it returns after that. `--asm` and `--run` call `vm_compile`. `--asm` prints the image with `vm_print`, including the `cost` total, and returns. `--run` calls `vm_exec` and returns that status.

The optimizer and the virtual machine do not read the AST. Their input is the TAC list from `tac.c`. `vm_compile` also receives the semantic result.

## Files

| File | Owner | Contents |
| --- | --- | --- |
| `custom.l` | Ali | Flex rules, in the order at the bottom of `language-spec.md` |
| `custom.y` | Maryam | The grammar: `program`, `matched` / `unmatched`, the event productions, and the precedence layers |
| `trace_lex.h` | Ali | `trace_lexer_open`, `trace_lexer_errors`, `yylex` |
| `ast.h`, `ast.c` | Maryam | The nodes in `AST_SPEC.md`. `--ast` prints this tree |
| `sem.c` | Maryam | `SEMANTIC_RULES.md` |
| `tac.c` | Maryam | `TAC_SPEC.md` |
| `opt.c` | Haris | `OPTIMIZER_SPEC.md` |
| `vm.c` | Haris | The virtual machine in `VM_SPEC.md` |
| `main.c` | shared | Opens the file, dispatches the flags |
| `Makefile` | Ali | `bison -d -v` emits `custom.tab.c`, `custom.tab.h`, and `custom.output`. Flex emits the lexer. The link is `main.c`, `ast.c`, `sem.c`, `tac.c`, `opt.c`, `vm.c`, `lex.yy.c`, and `custom.tab.c`, with `-DTRACE_LINK_PARSER` and `-lm` |

`bison -d -v` writes `custom.output` for the course pack. That file is not compiled into `trace`.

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
