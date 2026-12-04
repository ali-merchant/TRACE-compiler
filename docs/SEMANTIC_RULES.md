# TRACE semantic rules

Implemented in `sem.c`.

The semantic pass walks the tree from `AST_SPEC.md`. It does not change the shape of the tree. It writes a type on every expression and reports errors. On the first semantic error it still walks the rest of the tree, so one run can report more than one mistake. It does not emit three-address code.

A diagnostic is one line:

```text
file:line:col: semantic: message
```

`line` and `col` are the start of the offending construct. Categories used elsewhere are `lexical` and `syntax`, from the lexer and the parser.

## Scopes

A scope is a map from a name to a symbol: kind (variable, array, function), type, and, for an array, its length. For a function, the symbol also stores the parameter types in order.

Pass 1 walks only the top-level declarations and enters every function and every global variable. Pass 2 checks global initializers and function bodies.

A call may therefore appear earlier in the file than the function. Two functions may call each other.

Inside a function, the parameters and the body are one scope. A local variable in that body cannot reuse a parameter name. A nested block is a new scope and may shadow an outer name. Declaring the same name twice in one scope is an error. A use looks up the innermost scope that has the name. A use of a missing name is an error.

A local is invisible until the walk reaches its declaration. Until then, a use of that name binds to an outer declaration when one exists, including a global entered in pass 1. If no outer declaration has the name, the use is an error.

## Declarations

A global initializer is a literal, a brace list of literals, an event literal, or a brace list of event literals. Anything else at file scope is an error, including `event e = other`. A local initializer may be any expression.

An array length is an integer literal greater than zero. The brace list, when present, has exactly that many items. There is no array assignment of a whole array. An array parameter is not in the grammar.

A program that is going to run has exactly one `fn num main()` and that function has no parameters. Extra functions are allowed. A missing `main`, a second `main`, or a `main` with the wrong type or with parameters is an error. This check is skipped when the driver is only lexing or parsing.

## Expressions

| Form | Result |
| --- | --- |
| integer literal | `num` |
| real literal | `real` |
| character literal | `char` |
| string literal | `text` |
| `yes`, `no` | `bool` |
| variable | its declared type |
| index | the element type; the name must be an array; the index must be `num` |
| call | the function's return type |
| field | the type of that field on an `event`; the base must be an `event` |

`num` widens to `real` when an operator or an assignment needs a `real`. A `real` is never narrowed to `num`. `char`, `text`, `bool`, and `event` do not convert to anything else, and nothing converts to `event`.

| Operator | Operands | Result |
| --- | --- | --- |
| `+` | `num`/`num`, or numeric with widening | `num`, or `real` if either side is `real` |
| `+` | `text`/`text` | `text` |
| `-`, `*` , `/` | numeric, with widening | `num` or `real`, same rule as `+` |
| `%` | `num`/`num` | `num` |
| `<` `>` `<=` `>=` | numeric, with widening | `bool` |
| `==` `!=` | numeric with widening, or a pair of `char`, or a pair of `text`, or a pair of `bool` | `bool` |
| `&&` `\|\|` | `bool`/`bool` | `bool` |
| `!` | `bool` | `bool` |
| unary `+` `-` | `num` or `real` | the same type |

`%` on a `real` is an error. `&&` on a `num` is an error. Comparing a `num` to a `text` is an error.

Assignment writes the right-hand type onto the left-hand variable or element. The types must match, or the right-hand side is `num` and the left-hand side is `real`.

The condition of `if`, `while`, `for`, and `do` is `bool`.

`write` accepts `num`, `real`, `char`, `text`, and `bool`. `write` of an `event` is an error. `read` of an `event` is an error. A field read is not a `read` target; that is already excluded by the grammar.

## Events

An event literal has exactly the six names `id`, `seq`, `pid`, `parent`, `op`, and `target`, each once. `id`, `seq`, `pid`, and `parent` are `num` literals. `op` and `target` are `text` literals. A real, character, or boolean literal in any field is an error. An unknown name, a repeated name, or a missing name is an error. The source order of the six fields is free.

`name.field` requires `name` to be a scalar `event`. `name[index].field` requires `name` to be an array of `event` and `index` to be `num`. The result type is the field's type from the table in `language-spec.md`. `log.op` is an error when `log` is an array. `e[0].op` is an error when `e` is a scalar.

Assignment of `event` to `event` is allowed. It copies the pointer. No operator accepts an `event` operand. An `event` cannot be switched on.

A global `event` initializer is an event literal, or a brace list of event literals for an array. `event e = other` at file scope is an error. The same declaration inside a function is allowed when `other` has type `event`.

## Functions

A call's argument count equals the parameter count. Argument `i` is checked against parameter `i` with the same rule as assignment, including `num` to `real`.

A `return` expression uses that same rule against the function's return type. A function whose body contains no `return` is an error. This version does not check that every path reaches a `return`.

A call to a name that is not a function is an error. Using a function name as a variable is an error.

Recursion is a legal call. Nothing in this pass rejects it.

## Switch

The switch expression has type `num`, `char`, `bool`, or `text`. A `real` switch is an error. Each case literal has that same type. Two case literals with the same value are an error. `default` is optional. Arms do not fall through; that is already how the grammar is lowered, and this pass does not insert a break check.

## Constants that are errors here

A `%` of two `num` values is a semantic error when the right operand is the literal `0`. The left operand does not have to be a literal, so `x % 0` is rejected here. A `/` is a semantic error only when both operands are literals and the right one is zero, including `0.0`. Any other division by zero is left for the virtual machine. The message in either case is `division by zero`.

## Arrays at run time

An index that is out of range is not a semantic error, even when the index is a literal. The virtual machine checks the length.
