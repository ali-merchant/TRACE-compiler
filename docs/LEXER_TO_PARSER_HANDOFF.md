# Lexer to parser handoff

`custom.y` is the parser. It consumes the token contract in this file. Do not open a second token list, and do not rename a token without changing `custom.l`, `main.c`, and this file in the same edit.

The start symbol is `program`, a list of declarations. Statements use `matched` and `unmatched`, so `else` binds to the nearest `if`. Event declarations, event literals, and field reads are their own productions. Expressions are layered from `or_expr` through `and_expr`, `comparison`, `add`, `mul`, and `unary` to `primary`, so `&&` binds tighter than `||`, and `*` `/` `%` bind tighter than `+` `-`. Assignment is a statement. It is right-associative, and it is not an expression.

## A. Project overview

TRACE is a small statically typed imperative language. The name refers to a trace of system events. A program inspects a supplied log, correlates process activity with ordinary expressions, and prints a supporting event id with `write`. It is not an intrusion detector, a malware scanner, or a live collector.

Five types are the ordinary scalars: `num`, `real`, `char`, `text`, `bool`. The sixth type, `event`, is one fixed immutable record:

| Field | Type | Slot |
| --- | --- | --- |
| `id` | `num` | 0 |
| `seq` | `num` | 1 |
| `pid` | `num` | 2 |
| `parent` | `num` | 3 |
| `op` | `text` | 4 |
| `target` | `text` | 5 |

Field names are identifiers, not keywords. The order of fields in a literal is free. The semantic pass, not the parser, checks that all six names appear once and that each value has the right type. The grammar already requires each value to be a literal.

The pipeline is:

```text
source -> tokens -> AST -> annotated AST -> TAC -> optimized TAC -> bytecode -> VM
```

The lexer implements the first arrow. `./trace --tokens FILE` prints the token stream. `--ast`, `--tac`, `--opt`, `--asm`, and `--run` run the later phases.

The authoritative grammar is `docs/language-spec.md`. Node kinds are `docs/AST_SPEC.md`. This file is the lexer interface those two documents do not spell out in C.

## B. Complete token reference

`yylex` returns 0 at end of file. There is no EOF token. Bison numbers the tokens from the `%token` lines in `custom.y`, which is not the order of this table. The table groups keywords, then literals, then operators. Use the names. Do not hard-code the numbers.

Keywords carry no `yylval`. Identifiers and the four literal kinds carry the value shown.

| Token | Source | `yylval` | Example |
| --- | --- | --- | --- |
| `NUM` | `num` | none | `num` |
| `REAL` | `real` | none | `real` |
| `CHAR` | `char` | none | `char` |
| `TEXT` | `text` | none | `text` |
| `BOOL` | `bool` | none | `bool` |
| `EVENT` | `event` | none | `event` |
| `YES` | `yes` | none | `yes` |
| `NO` | `no` | none | `no` |
| `IF` | `if` | none | `if` |
| `ELSE` | `else` | none | `else` |
| `SWITCH` | `switch` | none | `switch` |
| `CASE` | `case` | none | `case` |
| `DEFAULT` | `default` | none | `default` |
| `FOR` | `for` | none | `for` |
| `WHILE` | `while` | none | `while` |
| `DO` | `do` | none | `do` |
| `FN` | `fn` | none | `fn` |
| `RETURN` | `return` | none | `return` |
| `READ` | `read` | none | `read` |
| `WRITE` | `write` | none | `write` |
| `IDENT` | letter or `_`, then letters, digits, `_` | `str`, owned | `log`, `number`, `Event` |
| `INT_LIT` | digits, decimal, value 0..2147483647 | `num` | `0`, `00` (value 0), `2147483647` |
| `REAL_LIT` | digits `.` digits, finite double | `real` | `1.5`, `10.25` |
| `CHAR_LIT` | `'`, one character or one escape, `'` | `ch`, decoded | `'A'`, `'\n'` |
| `TEXT_LIT` | `"`, characters or escapes, `"` | `str`, decoded, owned | `"hit"`, `""` |
| `GE` | `>=` | none | `>=` |
| `LE` | `<=` | none | `<=` |
| `EQ` | `==` | none | `==` |
| `NE` | `!=` | none | `!=` |
| `AND` | `&&` | none | `&&` |
| `OR` | `\|\|` | none | `\|\|` |
| `PLUS` | `+` | none | `+` |
| `MINUS` | `-` | none | `-` |
| `STAR` | `*` | none | `*` |
| `SLASH` | `/` | none | `/` |
| `PERCENT` | `%` | none | `%` |
| `GT` | `>` | none | `>` |
| `LT` | `<` | none | `<` |
| `NOT` | `!` | none | `!` |
| `ASSIGN` | `=` | none | `=` |
| `LPAREN` | `(` | none | `(` |
| `RPAREN` | `)` | none | `)` |
| `LBRACK` | `[` | none | `[` |
| `RBRACK` | `]` | none | `]` |
| `LBRACE` | `{` | none | `{` |
| `RBRACE` | `}` | none | `}` |
| `SEMI` | `;` | none | `;` |
| `COMMA` | `,` | none | `,` |
| `COLON` | `:` | none | `:` |
| `DOT` | `.` | none | `.` in `log[i].op` |

Keywords are case-sensitive whole words. `number` is `IDENT`. `Event` is `IDENT`. `eventual` is `IDENT`. `done` is `IDENT`.

There is no exponent. `1e10` is `INT_LIT` then `IDENT`. `5.` is `INT_LIT` then `DOT`. `.5` is `DOT` then `INT_LIT`. `1.5` is one `REAL_LIT`. A lone `&` or `|` is a lexical error, not a token. `&&` and `||` are tokens.

Escapes, in characters and strings, are `\n` `\t` `\\` `\'` `\"`. The value stored is the decoded character. The quotes are not part of the value.

`tests/lex/event_snip.lang` produces this stream. It was generated by `./trace --tokens` and checked against `tests/lex/event_snip.exp`:

```text
1:1 EVENT event
1:7 IDENT log
1:10 LBRACK [
1:11 IDENT i
1:12 RBRACK ]
1:13 DOT .
1:14 IDENT op
2:1 IDENT log
2:4 LBRACK [
2:5 IDENT i
2:6 RBRACK ]
2:7 DOT .
2:8 IDENT parent
3:1 LBRACE {
3:2 IDENT id
3:4 COLON :
3:6 INT_LIT 1
```

The field name after `DOT` is an `IDENT`. The lexer does not check that it is one of the six names.

## C. Semantic-value contract

`custom.y` is the only declaration of the union. Bison writes it into `custom.tab.h`. The lexer includes that header. The lexer writes only the first four members. The parser also stores `dtype`, `node`, `list`, `decls`, `expr`, `literal`, `eventlit`, `vardecl`, `param`, `fundecl`, `block`, `stmt`, and `case_node`.

```c
%union {
    int num;      /* INT_LIT, signed 32-bit value */
    double real;  /* REAL_LIT */
    int ch;       /* CHAR_LIT, decoded code, 0..127 for the legal escapes */
    char *str;    /* IDENT and TEXT_LIT */
    /* parser members follow: dtype, node, list, decls, expr, literal,
       eventlit, vardecl, param, fundecl, block, stmt, case_node */
}
```

Token types in the same file:

```c
%token <str> IDENT
%token <num> INT_LIT
%token <real> REAL_LIT
%token <ch> CHAR_LIT
%token <str> TEXT_LIT
```

Every other token is untyped. Reading `yylval` for an untyped token is meaningless.

`yes` and `no` are keywords. The parser supplies the boolean; the lexer does not put 0 or 1 in `yylval`.

Ownership: for `IDENT` and `TEXT_LIT`, `yylval.str` is allocated with `malloc`. The caller of `yylex` owns it. The pointer does not alias `yytext`, and the next `yylex` call does not free it. The token dump frees it after printing. The parser must store the pointer in the AST node and must not `strdup` it again. `docs/AST_SPEC.md` says the free walk frees that pointer. `INT_LIT`, `REAL_LIT`, and `CHAR_LIT` are passed by value.

`INT_LIT` is the mathematical value, so the source spelling `00` arrives as `0`. A digit string above `2147483647` is a lexical error and produces no token. A real that does not fit in a finite double is a lexical error and produces no token.

A decoded string may contain a newline because the source contained the two characters `\` and `n`. A raw newline inside quotes is not a string; it is `unterminated string`.

## D. Location contract

`custom.y` contains `%locations`. Bison's `YYLTYPE` is:

```c
typedef struct YYLTYPE {
    int first_line;
    int first_column;
    int last_line;
    int last_column;
} YYLTYPE;
```

The lexer writes `yylloc` for every token before `yylex` returns. Lines and columns are 1-based. `first_line` and `first_column` are the start of the token. For a string or character literal they are the opening quote, and `last_column` is the closing quote. A newline is column 1 of the next line. A CRLF pair is one line break.

Whitespace and comments are not tokens. They still advance the location, so the next token's column is the column after the comment.

Copy `yylloc.first_line` and `yylloc.first_column` onto the AST node. Syntax errors use the same shape as the other phases:

```text
file:line:col: syntax: message
```

Use the current token's location. The filename is not stored in `yylloc`; keep the path the driver already passed to `trace_lexer_open`.

## E. Scanner interface

| Call | Behavior |
| --- | --- |
| `void trace_lexer_open(FILE *fp, const char *filename)` | Scan `fp`. `filename` is only borrowed, and it must stay alive. Resets line, column, start condition, and the error count. |
| `int yylex(void)` | Next token, or 0 at EOF. Sets `yylval` and `yylloc`. |
| `int trace_lexer_errors(void)` | Count of lexical errors since `trace_lexer_open`. |

Declared in `trace_lex.h`. Defined in `custom.l`, except `yylex`, which Flex generates.

The lexer is not reentrant. Scan one file at a time. Call `trace_lexer_open` again before a second file; Flex will not leave EOF cleanly otherwise.

`yyin` is set by `trace_lexer_open`. Do not assign `yyin` yourself.

Build detail: the Makefile compiles `main.c` with `-DTRACE_LINK_PARSER` and links `custom.tab.c`. Bison defines `yylval` and `yylloc` there. `main.c` still has an `#ifndef TRACE_LINK_PARSER` block that defines those two symbols. The current Makefile does not use that block. Leaving both definitions in the link fails with a duplicate symbol.

Lexical errors go to stderr and do not become tokens. Scanning continues. `yylex` still returns 0 at EOF after errors. The driver exits 1 when `trace_lexer_errors()` is non-zero, and 0 when the file opened and the scan was clean. A missing file is `path:1:1: lexical: cannot open file` and exit 1.

EOF is a return of 0, not an error. A lexical error is not EOF. The parser can keep calling `yylex` after an error; it will see the later tokens and then 0. Check `trace_lexer_errors()` before treating a parse failure as purely syntactic. A file with a lexical error should not be reported as a successful parse.

## F. Grammar

The productions in `custom.y` follow `docs/language-spec.md`. Terminals map to tokens as follows: each quoted keyword is the keyword token of the same spelling, `id` is `IDENT`, `int_lit` is `INT_LIT`, `real_lit` is `REAL_LIT`, `char_lit` is `CHAR_LIT`, `text_lit` is `TEXT_LIT`, and each operator or punctuation mark is the token in the table above. `yes` and `no` are `YES` and `NO`.

`custom.y` resolves dangling else with `matched` and `unmatched`. `&&` is `AND` and binds tighter than `OR`. Both are left-associative. Assignment is a statement, right-associative, and it is not an expression. Postfix `.` is inside `primary`, tighter than unary `!`, `+`, and `-`.

Event productions, copied from the spec:

```text
var_decl       ::= type id ';'
                 | type id '=' expr ';'
                 | scalar_type id '[' int_lit ']' ';'
                 | scalar_type id '[' int_lit ']' '=' '{' expr_list '}' ';'
                 | 'event' id '=' event_lit ';'
                 | 'event' id '[' int_lit ']' ';'
                 | 'event' id '[' int_lit ']' '=' '{' event_lit_list '}' ';'

type           ::= scalar_type | 'event'
scalar_type    ::= 'num' | 'real' | 'char' | 'text' | 'bool'

event_lit      ::= '{' field_list '}'
field_list     ::= field_init | field_list ',' field_init
field_init     ::= id ':' literal
event_lit_list ::= event_lit | event_lit_list ',' event_lit

primary        ::= ...
                 | id '.' id
                 | id '[' expr ']' '.' id
                 | ...
```

`event e;` and `event e = log[i]` use the `type` productions. `event e = { ... }` uses `event_lit`, because a literal is not an expression. After `=`, `LBRACE` starts an event literal and any other token starts an expression. An event-array initializer is a brace list of event literals. A `num` array stays a brace list of expressions.

The second `IDENT` in `IDENT DOT IDENT` and in `IDENT LBRACK expr RBRACK DOT IDENT` is the field name. The grammar accepts any identifier there. An unknown name, a repeated name, a missing name, or a value whose type is not the field's type is a semantic error.

`( expr ) DOT IDENT` is a syntax error. `.` is only legal in the two primaries `id '.' id` and `id '[' expr ']' '.' id`. `log[i].op = "write"` is a syntax error. A field read is not an `lvalue`.

## G. AST contract

`ast.h` and `ast.c` exist. They are the node set in `docs/AST_SPEC.md`.

Nodes that already had a shape, and still do: `Program`, `FunDecl`, `VarDecl`, `Param`, `Block`, `If`, `Switch`, `Case`, `For`, `While`, `DoWhile`, `Assign`, `Return`, `Read`, `Write`, `Binary`, `Unary`, `Call`, `Index`, `Var`, `Literal`.

Nodes added for events:

| Kind | What to store |
| --- | --- |
| `EventLit` | list of `FieldInit`. Not an expression. |
| `FieldInit` | field-name string, `Literal` |
| `Field` | base name, optional index expression, field name. An expression. Not an lvalue. |

`VarDecl` gains an optional `EventLit` and an optional list of `EventLit`. A scalar `event e = log[i]` uses the old expression initializer and no `EventLit`. At most one initializer form is set. The array length is an integer literal node.

Every node stores `line` and `col`. A declaration uses the first token. A binary or unary expression uses the operator token. The parser allocates the tree. `main.c` frees it after `--ast`, and after `tac_lower` on every later flag. Bison destructors free only symbols discarded during error recovery. Identifier and string pointers are the lexer allocations; the free walk frees them once.

Constructors are declared in `ast.h` and defined in `ast.c`. Each takes the fields in `docs/AST_SPEC.md` plus `line` and `col`. A grammar action stores a node.

## H. Error conventions

```text
file:line:col: lexical: message
file:line:col: syntax: message
file:line:col: semantic: message
file:line:col: runtime: message
```

Lexical messages the lexer actually emits:

| Message | When |
| --- | --- |
| `invalid character` | one character that is not a token, including a lone `&` or `\|` |
| `unterminated comment` | `/*` without `*/`, reported at the `/` |
| `unterminated string` | raw newline or EOF inside `"`, reported at the opening quote |
| `unterminated character literal` | raw newline or EOF inside `'`, reported at the opening quote |
| `empty character literal` | `''` |
| `multi-character literal` | `'ab'`, reported at the extra character |
| `invalid escape` | a backslash that is not one of the five escapes |
| `integer out of range` | digits whose value exceeds 2147483647 |
| `real out of range` | a real that is not a finite double |
| `cannot open file` | `fopen` failed |
| `out of memory` | `malloc` failed |

Scanning continues after a lexical error. The bad lexeme is not returned as a token. `yylex` returns 0 only at EOF. If `trace_lexer_errors()` is non-zero at EOF, the driver exits 1 even though `yylex` returned 0.

## I. Build and integration

From a clean tree, at the repository root:

```text
make
make test
./trace --tokens tests/00_acceptance.lang
./trace --tokens tests/03_events.lang
./trace --tokens tests/lex/event_snip.lang
```

`make` runs `bison -d -v custom.y`, then `flex -o lex.yy.c custom.l`, then links the compiler:

```text
gcc -Wall -Wextra -std=c11 -g -D_POSIX_C_SOURCE=200809L -DTRACE_LINK_PARSER \
    -o trace main.c ast.c sem.c tac.c opt.c vm.c lex.yy.c custom.tab.c -lm
```

Generated `lex.yy.c`, `custom.tab.c`, `custom.tab.h`, and `custom.output` are gitignored, as is the `trace` binary. `custom.output` is for the parsing-techniques pack. It is not compiled in, and it is not an input to semantic analysis.

`make test` runs `sh tests/lex/check.sh`. That script diffs the focused token streams, checks the error fixtures, checks CRLF, checks a 400-digit real overflow, and tokenizes `00`, `01`, `02`, `03`, and `11_syntax.lang`. It also parses, checks syntax and semantic failures, checks the run oracles, and checks that `--asm` exits 0 and prints a `cost` line.

`-lm` is for later phases. The lexer itself does not need it. `-D_POSIX_C_SOURCE=200809L` is required so the Flex output can call `fileno` under `-std=c11`.

The token patterns are regular. Flex compiles them to one DFA. The generated lexer reads the file through Flex's input buffer (the default buffer size, refilled by `YY_INPUT`). A longer match wins, and an equal length uses the earlier rule, which is why the keyword rules sit above the identifier rule and the real rule sits above `.`. Start conditions, not a second language, handle an unterminated comment or literal: the DFA does not return a token for that input, and the action writes the diagnostic.

## J. Parser acceptance checklist

`make test` parses these programs:

- [x] `tests/00_acceptance.lang` — every non-event construct
- [x] `tests/01_precedence.lang` — `n + 1 - 2 * 3 / 1 % 2` is `(n + 1) - (((2 * 3) / 1) % 2)`
- [x] `tests/02_investigate.lang` — threshold loop, unchanged
- [x] `tests/03_events.lang` — three events; the intended later output is `3`

`tests/lex/event_snip.lang` is not in that list. It is an `event` fragment for `--tokens` only, and it is not a whole program.

`make test` rejects this syntax error:

- [x] `tests/11_syntax.lang` — `if` missing `)`. The lexer exits 0. The parser does not.

These are still required syntax errors. No committed test covers them:

- [ ] `log[i].op = "write";` inside a function — a field is not an lvalue
- [ ] `(log[i]).op` — `.` is only legal in the two primaries in the grammar
- [ ] an event literal that stops before `}` — syntax error at EOF or at the next statement

These are semantic failures, not syntax failures. `make test` covers the checked case. The open cases are still required, and no committed test covers them:

- [x] `num n = yes;`
- [ ] an event literal missing one field, repeating a field, or using an unknown field name
- [ ] `op: 1` or `id: "x"` inside an otherwise well-formed event literal
- [ ] `log.op` when `log` is an array, and `e[0].op` when `e` is a scalar event

Do not delete `tests/00_acceptance.lang`, `tests/01_precedence.lang`, or `tests/02_investigate.lang` to make room for the event program.
