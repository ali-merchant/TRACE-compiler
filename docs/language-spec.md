# TRACE

TRACE is a small imperative language for offline investigation of a supplied system-event trace. Programs use conditions, loops, functions, and arrays, with braces and semicolons. Five types are the ordinary scalars. The sixth, `event`, is a fixed immutable record of one observed action: an id, a sequence number, a process, its parent, an operation, and a target. A program correlates those records with ordinary expressions and prints the supporting id with `write`. There is no `flag`, `report`, or `inspect`.

A program is a list of variable declarations and function declarations. Execution starts at `fn num main()`.

Keywords are reserved and case-sensitive. `Num` is an identifier. `num` is a keyword. This list is frozen.

## Keywords

| Concept | Keyword |
| --- | --- |
| integer | `num` |
| float | `real` |
| character | `char` |
| string | `text` |
| boolean | `bool` |
| event record | `event` |
| true | `yes` |
| false | `no` |
| if | `if` |
| else | `else` |
| switch | `switch` |
| case | `case` |
| default | `default` |
| for | `for` |
| while | `while` |
| do | `do` |
| function | `fn` |
| return | `return` |
| input | `read` |
| output | `write` |

## Identifiers

An identifier is a letter (`A`–`Z` or `a`–`z`) or `_`, then zero or more letters, digits (`0`–`9`), or `_`.

## Comments

A line comment starts at `//` and runs through the end of that line.

A block comment starts at `/*` and runs through the next `*/`. It may cross lines. It does not nest. The first `*/` ends it.

Comments and whitespace are discarded. They are not tokens. A comment is recognized only outside character and string literals, because a literal is one token that consumes its own quotes.

## Statements and blocks

A simple statement ends with `;`.

A block opens with `{` and closes with `}`.

`if`, `switch`, `for`, and `while` do not take a semicolon of their own. Their body is a statement, usually a block. `do`-`while` does end with `;` after the condition.

Punctuation used by the grammar: `( ) [ ] { } , : ;`

## Literals

| Literal | Shape | Examples |
| --- | --- | --- |
| integer | one or more digits | `0`, `4`, `10` |
| real | digits, `.`, digits | `1.5` |
| character | `'`, one character or an escape, `'` | `'A'`, `'\n'` |
| string | `"`, characters or escapes, `"` | `"ok"`, `""` |
| boolean | the keywords themselves | `yes`, `no` |

Both sides of the `.` in a real are required. `.5` and `5.` are not reals.

Escapes, in characters and strings: `\n` `\t` `\\` `\'` `\"`. A raw newline cannot appear inside a literal.

Unary `-` is an operator. There is no negative literal. `-3` is the unary operator applied to `3`.

An integer literal is decimal. Leading zeros do not select another base: `00` has value `0`. The value must fit in a signed 32-bit integer, which is the width of `num`. `2147483647` is legal. `2147483648` is a lexical error and does not become a token. A real literal must be a finite double-precision value; a value that overflows that range is a lexical error. There is no exponent form. `1e10` is an integer followed by an identifier.

# Examples

Declaration and assignment of the five types:

```
num n = 4;
real r = 1.5;
char c = 'A';
text s = "ok";
bool flag = yes;
```

The same declarations can be split. `num n;` declares `n`. `n = 4;` assigns it.

Arithmetic `+ - * / %`:

```
n = n + 1 - 2 * 3 / 1 % 2;
```

Relational `> < >= <= == !=`, then logical AND `&&`, OR `||`, and NOT `!`:

```
flag = n > 0 && n >= 1 || n < 9 && n <= 8 || n == 4 || n != 5;
flag = !flag;
```

`if`:

```
if (flag) { write s; }
```

`if`-`else`:

```
if (n > 0) { write c; } else { write r; }
```

Nested `if`. The inner `else` belongs to the inner `if`:

```
if (x < lo) { return lo; }
else {
  if (x > hi) { return hi; }
  else { return x; }
}
```

`switch` with `case` and `default`. An arm does not fall through. There is no `break` keyword. `default`, when present, is last:

```
switch (n) {
  case 0: write 0;
  case 1: write 1;
  default: write n;
}
```

`for`:

```
for (i = 0; i < 3; i = i + 1) { sum = sum + a[i]; }
```

`while`:

```
while (i > 0) { i = i - 1; }
```

`do`-`while`:

```
do { sum = sum + 1; } while (sum < 20);
```

A function with parameters and `return`, and a call:

```
fn num clamp(num lo, num hi, num x) {
  if (x < lo) { return lo; }
  else { return x; }
}

sum = clamp(0, 10, sum);
```

Array declaration, initialization, and indexing. `num a[3];` declares without an initializer. The other form initializes in the declaration:

```
num a[3] = {1, 2, 3};
a[0] = 1;
sum = sum + a[i];
```

The size in a declaration is an integer literal. The index in an expression is any expression. One dimension only.

Input and output:

```
read n;
write n;
```

`read` takes a variable or an index (`read a[i];`). `write` takes any expression.

# Event

`event` is a sixth type. It is not a user-defined record. Every event has the same six fields. The field names are identifiers, not keywords, so a variable may still be named `id` or `op`.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `num` | Event identifier |
| `seq` | `num` | Position in the trace |
| `pid` | `num` | Process that acted |
| `parent` | `num` | Parent process id |
| `op` | `text` | Operation performed |
| `target` | `text` | Object acted on |

A literal names all six fields once each. The order of the fields is free. Each value is a literal, not a general expression. The only way to build an event is this literal. Copying an event copies a pointer to that immutable block.

```
event log[3] = {
  { id: 1, seq: 1, pid: 10, parent: 1, op: "spawn", target: "shell" },
  { id: 2, seq: 2, pid: 20, parent: 10, op: "spawn", target: "helper" },
  { id: 3, seq: 3, pid: 20, parent: 10, op: "write", target: "/tmp/x" }
};
```

A field is read from a name, or from an index of a name:

```
event e = log[i];
write e.id;
if (log[i].op == "write" && log[i].parent == 10) { write log[i].id; }
```

`log[i].op` is one primary. A field is not an lvalue. `log[i].op = "write"` is not a program. `(log[i]).op` is not a field read. `e.unknown` is legal syntax and a semantic error. Which fields are present, whether any field is repeated, and whether each literal has the field's type are semantic checks, not lexical ones.

# Grammar

This is the grammar to implement. It is written so a later Bison file can follow it production by production.

The expression chain required by the plan is `expr` → comparison → `add` → `mul` → `unary` → `primary`. Two layers sit between `expr` and comparison: `or_expr`, then `and_expr`. They are there so this grammar and the precedence table bind `||` and `&&` the same way. Assignment is a statement, not an expression, and it is looser than `||`.

```
program        ::= decl_list
decl_list      ::= decl decl_list | ε
decl           ::= var_decl | fun_decl

var_decl       ::= type id ';'
                 | type id '=' expr ';'
                 | scalar_type id '[' int_lit ']' ';'
                 | scalar_type id '[' int_lit ']' '=' '{' expr_list '}' ';'
                 | 'event' id '=' event_lit ';'
                 | 'event' id '[' int_lit ']' ';'
                 | 'event' id '[' int_lit ']' '=' '{' event_lit_list '}' ';'

fun_decl       ::= 'fn' type id '(' param_opt ')' block
param_opt      ::= param_list | ε
param_list     ::= param | param_list ',' param
param          ::= type id

type           ::= scalar_type | 'event'
scalar_type    ::= 'num' | 'real' | 'char' | 'text' | 'bool'

event_lit      ::= '{' field_list '}'
field_list     ::= field_init | field_list ',' field_init
field_init     ::= id ':' literal
event_lit_list ::= event_lit | event_lit_list ',' event_lit

block          ::= '{' item_list '}'
item_list      ::= item item_list | ε
item           ::= var_decl | stmt

stmt           ::= matched | unmatched

matched        ::= 'if' '(' expr ')' matched 'else' matched
                 | simple
                 | 'switch' '(' expr ')' '{' case_list default_opt '}'
                 | 'for' '(' for_init ';' expr ';' for_step ')' matched
                 | 'while' '(' expr ')' matched
                 | 'do' matched 'while' '(' expr ')' ';'
                 | block

unmatched      ::= 'if' '(' expr ')' stmt
                 | 'if' '(' expr ')' matched 'else' unmatched
                 | 'for' '(' for_init ';' expr ';' for_step ')' unmatched
                 | 'while' '(' expr ')' unmatched
                 | 'do' unmatched 'while' '(' expr ')' ';'

simple         ::= assign ';'
                 | 'return' expr ';'
                 | 'read' lvalue ';'
                 | 'write' expr ';'

for_init       ::= assign | ε
for_step       ::= assign | ε

assign         ::= lvalue '=' expr
                 | lvalue '=' assign
lvalue         ::= id | id '[' expr ']'

case_list      ::= case_arm | case_list case_arm
case_arm       ::= 'case' literal ':' stmt
default_opt    ::= 'default' ':' stmt | ε
literal        ::= int_lit | real_lit | char_lit | text_lit | 'yes' | 'no'

expr           ::= or_expr
or_expr        ::= or_expr '||' and_expr | and_expr
and_expr       ::= and_expr '&&' comparison | comparison
comparison     ::= comparison relop add | add
relop          ::= '>' | '<' | '>=' | '<=' | '==' | '!='
add            ::= add addop mul | mul
addop          ::= '+' | '-'
mul            ::= mul mulop unary | unary
mulop          ::= '*' | '/' | '%'
unary          ::= unop unary | primary
unop           ::= '!' | '-' | '+'
primary        ::= int_lit | real_lit | char_lit | text_lit | 'yes' | 'no'
                 | id
                 | id '(' arg_opt ')'
                 | id '[' expr ']'
                 | id '.' id
                 | id '[' expr ']' '.' id
                 | '(' expr ')'
arg_opt        ::= expr_list | ε
expr_list      ::= expr | expr_list ',' expr
```

`id`, `int_lit`, `real_lit`, `char_lit`, and `text_lit` are tokens. Every quoted word is a keyword token. A local variable uses `var_decl` as a block item. A declaration is not a `stmt`, so `if (flag) num x = 1;` is not a program.

A `switch` arm is one statement. Braces make a multi-statement arm. Arms do not fall through, so the grammar has no `break`. `default` is optional and, if written, last. At least one `case` is required.

The condition of `for` is required. The init and the step may be empty. `for (; i < 3; )` is legal. `for (;;)` is not, because the middle `expr` is required.

Function declarations are only at program level. A function returns one of the six types. There is no void type. Parameters are scalars, not arrays. An `event` parameter is a scalar. An array of events is still not a parameter.

`event e;` and `event e = log[i]` use the `type` productions. `event e = { ... }` uses `event_lit`, because an event literal is not an expression. After `=`, `{` starts an event literal and any other token starts an expression. An event array initializer is a brace list of event literals. A scalar array initializer stays a brace list of expressions. The two braces are not the same production.

The second `id` in `id '.' id` and in `id '[' expr ']' '.' id` is the field name. It is an identifier token. The parser does not check that it is one of the six fields.

These are syntax rules. They do not check types, arities, declaration order, array bounds, or whether an event literal has each field once. Those belong to Phase 4. In particular, `1 = 2` is already illegal here because the left of `=` must be an lvalue, but `num n = yes;` is legal syntax and a type error later. `a < b == c` is legal syntax. It means `(a < b) == c`. `log[i].op = "write"` is illegal here because a field read is not an lvalue. `(log[i]).op` is illegal here because `.` is only part of those two primaries.

# Precedence and associativity

Tightest binding is at the top.

| Operators | Associativity |
| --- | --- |
| postfix `.` | — |
| unary `!` `+` `-` | right |
| `*` `/` `%` | left |
| `+` `-` | left |
| `>` `<` `>=` `<=` `==` `!=` | left |
| `&&` | left |
| `\|\|` | left |
| `=` | right |

All six relational operators share one level. `==` does not bind tighter than `<`.

`&&` binds tighter than `||`. Both are left-associative, same as the other binary operators. The required note for arithmetic and relational is: left. Unary and assignment are right.

Postfix `.` is part of `primary`, so it binds tighter than unary `!` `+` `-`. `-log[i].pid` is `-(log[i].pid)`.

There is no `++` and no `--`. Adding one to `i` is the assignment `i = i + 1`.

`n + 1 - 2 * 3 / 1 % 2` parses as `(n + 1) - (((2 * 3) / 1) % 2)`.

`n > 0 && n >= 1 || n < 9` parses as `((n > 0) && (n >= 1)) || (n < 9)`.

`a = b = 1` is the assignment production `lvalue '=' assign`, so it is `a = (b = 1)`. `=` is not inside `expr`, so `a = b || c` is `a = (b || c)`.

## Dangling else

Else belongs to the nearest if.

This shorter pair is ambiguous, and it is not the grammar above:

```
stmt ::= 'if' '(' expr ')' stmt
       | 'if' '(' expr ')' stmt 'else' stmt
```

`if (a) if (b) s1 else s2` would then have two trees. In one, `else` belongs to the inner `if`. In the other, it belongs to the outer `if`.

The productions that enforce the rule are `matched` and `unmatched` in the grammar above. An `if` with an `else` is `matched` only when both bodies are `matched`. An `if` with no `else` is `unmatched`. The alternative `'if' '(' expr ')' matched 'else' unmatched` is the open outer `if`: its `else` is already taken, and the body after that `else` is still open. An unmatched `if` cannot be the then-body of an if-else, so the `else` cannot skip an inner `if` to reach an outer one.

`for`, `while`, and `do` repeat the same split. A loop whose body is an open `if` is itself open, so this program has one tree, and the `else` belongs to the inner `if`:

```
while (i > 0) if (flag) write i; else i = i - 1;
```

## Left recursion, removed

`add` is left-recursive. That is the production to keep for a bottom-up parser. It is what makes `+` and `-` left-associative:

```
add ::= add addop mul | mul
```

The same language with the left recursion removed, using a tail:

```
add  ::= mul add_tail
add_tail ::= addop mul add_tail | ε
```

`addop mul add_tail` sits to the right of `mul`, so this version is right-recursive. A top-down parser can use it. It is the same strings, not the same associativity, unless the parser builds the tree on the way back. The grammar in the section above keeps the left-recursive form.

# Classification

The token rules of TRACE are a regular language, Chomsky Type-3. An identifier is one letter or underscore and then any run of letters, digits, and underscores. A real is digits, a dot, and digits. Each keyword is a fixed word. Whitespace is a run of spaces, tabs, and newlines. A line comment is `//` and then anything except a newline. A block comment is `/*`, then anything that does not contain `*/`, then `*/`. None of these patterns needs to count or to remember an earlier token. Each one is a regular expression, and a finite automaton accepts it. That is the lexer, `custom.l`.

The phrase grammar is context-free, Chomsky Type-2, and it is not regular. A block is `{`, then items, then `}`, and an item may contain another block, with no fixed depth. Parentheses in expressions nest the same way, and so do `matched` if-else pairs. A regular language can force a bound on nesting, or it can accept a run of `{` followed later by a run of `}`, but it cannot require the counts to be equal for every depth. The recursive productions do require that. A pushdown automaton can check it. That parser is the grammar in `custom.y`. The file currently declares tokens and a placeholder start symbol. The productions are not written yet.

This spec does not make TRACE context-sensitive. "A name is used only after it is declared" and "a call has as many arguments as the function has parameters" depend on a table built while walking the tree. Those checks are Phase 4. Folding them into the grammar would drag the language toward Type-1 and would not make the parser easier.

# Architecture

A TRACE compiler is seven phases. Each phase reads one result and writes one result.

Phase 1 is this specification. The file is `docs/language-spec.md`. It freezes the tokens, the grammar, and the precedence. It does not read a program.

Phase 2 is the lexer. The file is `custom.l`. It reads source text and writes a token stream. It discards whitespace and comments. It does not know about statements, types, or nesting.

Phase 3 is the parser. It must accept a program only when the grammar above derives it. It does not evaluate expressions or decide whether a name was declared. `custom.y` currently declares the tokens and a placeholder start symbol, so Bison can emit the header. The productions are not written yet.

Phases 4 and 5 belong to Teammate 2. Phase 4 is semantic analysis, specified in `docs/SEMANTIC_RULES.md`. Phase 5 is three-address code, specified in `docs/TAC_SPEC.md`. The parser hands over the tree defined in `docs/AST_SPEC.md`.

Phases 6 and 7 belong to Teammate 3. Phase 6 is the optimization pipeline in `docs/OPTIMIZER_SPEC.md`. Phase 7 is the register machine and interpreter in `docs/VM_SPEC.md`.

Who calls whom is `docs/INTEGRATION_CONTRACT.md`. The program list is `docs/ACCEPTANCE_TESTS.md`. The approved choices are listed in `docs/V1.md`.

# Check against the sample

`tests/00_acceptance.lang` was read against the grammar above. It is one program, two functions, and it uses every non-event example in this spec. It does not use `event` or `.`. Line by line:

| Sample lines | Production |
| --- | --- |
| `fn num bound(...) { ... }` | `fun_decl`, three `param`s, `block` |
| `if (x < lo) { return lo; } else { if ... }` | `matched` if-else; the inner `if` is the nearest `if` for the inner `else` |
| `fn num main() { ... }` | `fun_decl` with empty `param_opt` |
| `num eventCount = 5;` through `bool isSuspicious = yes;` | `var_decl` of the form `type id '=' expr ';'` |
| `num events[5] = {12, 45, 90, 23, 88};` | array `var_decl` with `expr_list` |
| `num threshold = 80;` | `var_decl` |
| `eventCount = eventCount + 1 - 2 * 3 / 1 % 2;` | `assign` of an `add` / `mul` chain |
| `isSuspicious = eventCount > 0 && ... \|\| ...;` | `assign` of `or_expr` / `and_expr` / `comparison`, all six relational operators |
| `isSuspicious = !isSuspicious;` | `unary` |
| `read eventCount;` and `write label;` | `simple` |
| `if (isSuspicious) { write mark; }` | `matched` if, body is a `block` |
| `if (eventCount > 0) { write weight; } else { write mark; }` | `matched` if-else |
| `switch (threshold)` / `case 0` / `case 80` / `default` | `matched` switch, `literal` labels, `default_opt` |
| `for (i = 0; i < 5; i = i + 1) { if (events[i] > threshold) ... }` | `for_init` and `for_step` are `assign`; the index is `primary`; the body is a `block` |
| `while (i > 0) { i = i - 1; }` | `while` with a `block` body |
| `do { spins = spins + 1; } while (spins < 3);` | `do` `matched` `while` |
| `suspiciousCount = bound(0, 10, suspiciousCount);` | `assign` whose `expr` is a call `primary` |
| `write suspiciousCount;` and `return 0;` | `simple` |

No line in `00_acceptance.lang` required a production outside this grammar. The `and_expr` and `or_expr` layers make the sample's `&&` and `||` match the precedence table.

`tests/03_events.lang` is the event program. It writes the id `3`.

| Sample lines | Production |
| --- | --- |
| `event log[3] = { { id: 1, ... }, ... };` | `event` array `var_decl`, `event_lit_list`, `field_init` |
| `log[i].op` and `log[i].parent` and `log[i].id` | primary `id '[' expr ']' '.' id` |

# Lexical rules

`custom.l` implements these rules, in this order.

Discard these before any token rule. They are not tokens. They have to win over `/` and `*`, or a comment would become two operators:

1. Whitespace: space, tab, carriage return, newline.
2. Line comment: `//` through the end of the line.
3. Block comment: `/*` through the next `*/`, not nested.

Then the token rules, in this order. On a tie, the earlier rule wins. A longer match still beats a shorter one, so `number` is an identifier and `1.5` is a real.

**Keywords**, as whole words:

`num` `real` `char` `text` `bool` `event` `yes` `no` `if` `else` `switch` `case` `default` `for` `while` `do` `fn` `return` `read` `write`

**Identifiers:**

a letter or `_`, then letters, digits, `_`

**Literals**, real before integer, or `1.5` splits into `1`, `.`, `5`:

1. real: digits, `.`, digits
2. integer: digits
3. character: `'`, one character or one escape, `'`
4. string: `"`, characters or escapes, `"`

**Two-character operators**, before the single-character rules, or `>=` splits into `>` and `=`:

`>=` `<=` `==` `!=` `&&` `||`

**Single-character operators and punctuation:**

`+` `-` `*` `/` `%` `>` `<` `!` `=` `(` `)` `[` `]` `{` `}` `;` `,` `:` `.`

The real rule is longer than `.`, so `1.5` is one real. `5.` is an integer and then a dot. `.5` is a dot and then an integer. `.` is the field-access token in `log[i].op`.

A lexical error does not become a token. Scanning continues after it. The diagnostic shape is `file:line:col: lexical: message`, with the column of the start of the bad lexeme. The errors are: an invalid character (including a lone `&` or `|`), an unterminated comment, an unterminated string, an unterminated character literal, an empty character literal, a multi-character literal, an invalid escape, an integer outside the signed 32-bit range, and a real that is not a finite double. Token names, `yylval`, and ownership are in `docs/LEXER_TO_PARSER_HANDOFF.md`.
