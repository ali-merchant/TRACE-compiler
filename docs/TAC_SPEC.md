# TRACE three-address code

Implemented in `tac.c`.

The TAC pass reads a tree that has already passed semantic analysis. Every expression node has a type. The pass prints a list of instructions and also keeps them in memory as structs. It does not optimize and it does not allocate registers.

## Instruction

The printed form is one opcode and its operands. In memory an instruction is a struct: a tagged destination and two tagged operands, plus a separate field name, call name, or label when the opcode needs one. `tac_print` skips a label whose name starts with `@`. `tac_lower` still inserts `@function` before each body, and the virtual machine uses that label.

| Opcode | Shape | Meaning |
| --- | --- | --- |
| `copy` | `dst = src` | `src` is a name or a literal |
| `bin` | `dst = a op b` | `op` is `+ - * / % < > <= >= == != && \|\|` |
| `un` | `dst = op a` | `op` is `!`, unary `-`, or unary `+` |
| `load` | `dst = base[idx]` | array read |
| `field` | `dst = field src, name` | `src` is an event. `name` is `id`, `seq`, `pid`, `parent`, `op`, or `target` |
| `store` | `base[idx] = src` | array write |
| `param` | `param src` | next argument, left to right |
| `call` | `dst = call name, n` | `n` is the argument count; `dst` is the return value |
| `ret` | `return src` | leave the function |
| `label` | `name:` | a jump target |
| `ifz` | `ifFalse src goto name` | jump when `src` is false |
| `goto` | `goto name` | unconditional jump |
| `read` | `read dst` | `dst` is a scalar name, not an index |
| `write` | `write src` | |

An index on the left of an assignment is a `store`. An index on the right is a `load`. `read` of an index is a `read` into a fresh temporary, then a `store`.

`name.field` emits `field` with that name as the source. `name[index].field` emits a `load` of the array element, then `field` on the temporary. The field slots are `id` 0, `seq` 1, `pid` 2, `parent` 3, `op` 4, `target` 5. The opcode carries the name; the code generator uses the slot number.

Literals may be operands. A temporary is created only when a value must be named for a later instruction.

## Names

A global variable is `g.name`. A local or a parameter is `function.name`. A second declaration of the same name in that function, which is what a nested block does when it shadows, is `function.name.N` with `N` starting at 1. In `tests/16_runtime.lang` the outer `x` is `main.x` and the inner `x` is `main.x.1`. A temporary is `function.tN` and a label is `function.LN`. Counters restart at 0 in each function. Two locals in different functions may both be called `i`; their TAC names differ.

A local whose source name is `t` followed by digits, such as `num t0`, receives the same spelling as a temporary (`main.t0`). The optimizer treats every such spelling as a temporary. No acceptance program uses that name.

String literals keep their quotes in the operand (`"hit"`). Character literals keep their quotes (`'S'`). `yes` and `no` are the bool literals. A `real` literal is printed with a decimal point. An event literal is printed as `{id:7, seq:1, pid:2, parent:3, op:"read", target:"f"}`.

## Lowering

An expression walks left, then right, then emits the operator into a fresh temporary. The temporary's name is the value of that expression. `&&` and `||` use that same order. Both sides run. They are not lowered to jumps.

`if (c) then S1 else S2`:

```text
t = c
ifFalse t goto Lelse
S1
goto Lend
Lelse:
S2
Lend:
```

An `if` with no else omits `Lelse` and the `goto Lend`. The false jump goes to `Lend`.

`while (c) S`:

```text
Lcond:
t = c
ifFalse t goto Lend
S
goto Lcond
Lend:
```

`do S while (c)`:

```text
Ltop:
S
t = c
ifFalse t goto Lend
goto Ltop
Lend:
```

`for (init; c; step) S` emits `init`, then the same shape as `while`, with `step` at the bottom of the body, before the jump to `Lcond`. A missing init or step emits nothing.

`switch` tests the saved value against each case literal in order. A match runs that arm and jumps to the end. It does not enter the next arm. If no arm matches, the default runs when it exists. With no default, control goes to the end.

A call evaluates arguments left to right, emits one `param` each, then `call`.

`return` evaluates the expression and emits `ret`.

A scalar declaration with an initializer is a `copy`, or the instructions for the initializer followed by a `copy` of its temporary. An array declaration emits one `store` per brace item, index `0`, `1`, `2`, and so on. An array with no brace list emits nothing; the virtual machine zero-fills it.

## Worked example

`tests/02_investigate.lang` lowers to this list. The first `main.i = 0` is the declaration. The second is the `for` initializer.

```text
main.events[0] = 12
main.events[1] = 45
main.events[2] = 90
main.events[3] = 23
main.events[4] = 88
main.threshold = 80
main.suspiciousCount = 0
main.i = 0
main.i = 0
main.L0:
main.t0 = main.i < 5
ifFalse main.t0 goto main.L1
main.t1 = main.events[main.i]
main.t2 = main.t1 > main.threshold
ifFalse main.t2 goto main.L2
main.t3 = main.suspiciousCount + 1
main.suspiciousCount = main.t3
main.L2:
main.t4 = main.i + 1
main.i = main.t4
goto main.L0
main.L1:
write main.suspiciousCount
return 0
```

The two hits are `90` and `88`. The written value is `2`.

`log[i].op` in `tests/03_events.lang` lowers as a load and then a field. In that program `main.t0` is the loop test `main.i < 3`, so the first field uses the next two temporaries:

```text
main.t1 = main.log[main.i]
main.t2 = field main.t1, op
```
