# TRACE AST

`ast.h` and `ast.c` are the tree the parser in `custom.y` allocates. Later passes annotate that tree. They do not rebuild it.

The C types are `NodeKind`, `StmtKind`, and `ExprKind`. A statement is `NODE_STMT` plus a `StmtKind`. An expression is `NODE_EXPR` plus an `ExprKind`. The names in the table below are the ones `ast_print` prints.

Each node is one heap object. The parser allocates the tree. `main.c` frees it. `--ast` prints the tree and then frees it. Every later flag runs semantic analysis and `tac_lower`, then frees the tree before the optimizer or the virtual machine runs. Those phases never see the AST. During a syntax error, Bison destructors free symbols the parser discards. The lexer allocates identifier text and string-literal text with `malloc` and passes ownership in `yylval.str`. The parser stores that pointer in the node and does not copy it again. The free walk frees it. A character or numeric literal is stored by value. The contract is `docs/LEXER_TO_PARSER_HANDOFF.md`.

Every expression node has a `type` field. The parser sets it to unknown. The semantic pass writes the result type. Statement nodes have no type.

Every node stores `line` and `col`. A declaration, a statement, and most primaries copy the first token. A binary expression copies the operator token, and a unary expression copies `!`, `+`, or `-`. A type error on `+` is therefore reported at the operator. Those two integers are not heap pointers.

## Node kinds

| Kind | Fields |
| --- | --- |
| `Program` | list of `FunDecl` and `VarDecl` |
| `FunDecl` | return type, name, parameter list, `Block` |
| `VarDecl` | type, name, optional array length, optional initializer expression, optional list of initializer expressions, optional `EventLit`, optional list of `EventLit` |
| `EventLit` | list of `FieldInit` |
| `FieldInit` | field name, `Literal` |
| `Field` | base name, optional index expression, field name |
| `Param` | type, name |
| `Block` | list of items; an item is a `VarDecl` or a statement |
| `If` | condition, then statement, optional else statement |
| `Switch` | expression, list of `Case`, optional default statement |
| `Case` | literal, statement |
| `For` | optional init `Assign`, condition, optional step `Assign`, body |
| `While` | condition, body |
| `DoWhile` | body, condition |
| `Assign` | lvalue, expression |
| `Return` | expression |
| `Read` | lvalue |
| `Write` | expression |
| `Binary` | operator, left, right |
| `Unary` | operator, operand |
| `Call` | name, argument list |
| `Index` | array name, index expression |
| `Var` | name |
| `Literal` | kind (`num`, `real`, `char`, `text`, `bool`) and the value |

`Field` is an expression. Its type is the type of that field, written later by the semantic pass. It is not an lvalue. `EventLit` is not an expression. It appears only as a `VarDecl` initializer.

An lvalue is a `Var` or an `Index`. The left side of `Assign` and the target of `Read` are lvalues. A call is not an lvalue. A `Field` is not an lvalue.

`If` with no else has a null else pointer. `Switch` with no default has a null default pointer. `For` with an empty init or an empty step has a null pointer there. The condition is never null: the grammar requires it.

A chained assignment such as `x = y = 4` is still one `Assign` statement. The right-hand side is an `AssignExpr`, which is `EXPR_ASSIGN` and holds the inner `Assign`. `ast_print` prints `AssignExpr(...)`. The value of that expression is the value of the inner assignment. `tests/16_runtime.lang` uses this form.

A `VarDecl` has one of these shapes, matching the grammar:

- scalar, no initializer
- scalar, one initializer expression
- array, length, no initializer
- array, length, and a brace list of expressions
- scalar `event`, one `EventLit`
- `event` array, length, and a brace list of `EventLit` nodes

A scalar `event` initialized from an expression, such as `event e = log[i]`, uses the existing initializer expression and no `EventLit`. At most one of the expression initializer, the expression list, the `EventLit`, and the `EventLit` list is set.

The length of an array declaration is an integer literal node, not a general expression. The field name on `Field` and on `FieldInit` is the identifier text the lexer allocated.

## What the parser does not do

The parser does not look names up, does not check types, and does not fold constants. `num n = yes;` is a legal tree. The semantic pass rejects it.

Printing a construct name from a grammar action is not the handoff. The action stores a node.
