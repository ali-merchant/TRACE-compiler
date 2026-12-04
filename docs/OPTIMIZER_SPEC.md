# TRACE optimizer

Implemented in `opt.c`. It rewrites the TAC list in place. Opcodes and names stay those of `TAC_SPEC.md`. It does not emit bytecode.

The input is one instruction list for the whole program. The optimizer builds no control-flow graph and no basic-block list. `opt_run` calls seven passes, once each, in the order below. It does not return to an earlier pass. Constant propagation can turn both operands of a `bin` into literals, and that `bin` is not folded afterward.

`--asm` and `--run` run the same passes and print nothing. `--opt` dumps.

## Dump

`opt_run` walks eight headings. The function pointer for the first is null.

| Order | Heading | Pass |
| --- | --- | --- |
| 1 | basic blocks | none |
| 2 | constant folding | `pass_fold` |
| 3 | constant propagation | `pass_const_prop` |
| 4 | copy propagation | `pass_copy_prop` |
| 5 | common subexpressions | `pass_cse` |
| 6 | dead code | `pass_dead` |
| 7 | loop-invariant code | `pass_loop` |
| 8 | peephole | `pass_peephole` |

For each heading, `--opt` prints `=== <heading> ===`, the TAC, runs the pass when there is one, then prints `=== <heading> after ===` and the TAC again. The basic-blocks heading performs no rewrite, so that pair is the incoming list printed twice.

Copy propagation and common subexpressions each walk the list in straight-line spans. A span starts at the first instruction, at a label, or at the instruction after a `goto`, `ifFalse`, or `return`. It includes the next `goto`, `ifFalse`, or `return`, and it stops before the instruction after that jump or `return`. A label starts a new span. The span's table is discarded at the boundary. The instruction after `ifFalse` starts a fresh span, so a value does not travel along the fall-through.

## Constant folding

Turn a literal `bin` or `un` into a `copy` of the result so later passes see a literal. The destination name is unchanged. The `copy` is not removed.

A unary instruction folds when its operand is already a literal.

- `!` of a bool or a num becomes a bool. A num is true when it is nonzero.
- Unary `-` and unary `+` of a num stay a num. Of a real, they stay a real.

A binary instruction folds when both operands are literals.

- `+` of two texts concatenates them. A null text pointer counts as empty.
- `&&` and `||` become a bool. A bool uses its value, a num is true when nonzero, and any other literal kind counts as false.
- Two nums use host `int` arithmetic for `+ - * / %`. `/` truncates toward zero.
- If either operand is real, `+ - * /` use double and the result is real.
- Comparisons `< > <= >= == !=` of numeric operands, including two nums, become a bool. The compare is done on doubles.
- `==` and `!=` of two chars, two bools, or two texts become a bool. Texts compare by contents.

`/` or `%` by zero is left as the original `bin`. `%` of a real is left as the original `bin`. Any other operator or operand mix is left unchanged.

Limitation: the pass runs only here. Constant propagation can build a `bin` of two literals, and nothing folds that `bin` afterward.

## Constant propagation

Substitute a literal for a name that the list assigns once, so uses do not depend on that `copy`.

A name qualifies when exactly one instruction in the whole list defines it and that instruction is a `copy` of a non-name value (num, real, char, text, bool, or event). At every later index the pass rewrites these operands when they are that name: the value of `copy`, `un`, `param`, `return`, `ifFalse`, and `write`; both operands of `bin`; the index and the stored value of `store`; the index of `load`. The defining `copy` is left in place. Dead code is the pass that may delete it.

The base of a `load` or `store`, and the source of a `field`, stay names.

Limitation: the one `copy` is trusted at every later index, including across a jump that skips it and across a function label. The count is over the whole program list. A second definition anywhere disables the name everywhere. The pass does not rescan, so after `a = 1` the copy `b = a` becomes `b = 1` and a later use of `b` is still the name `b`.

## Copy propagation

Point a use at the source of a name-to-name `copy`, so the `copy` can die and so identical `bin`s can match.

Inside the current straight-line span, a `copy` whose source is a name records destination → source. Later uses of the destination in that span are rewritten to the source. The source is rewritten before the alias is recorded, so `b = a` followed by `c = b` records `c` → `a`. The `copy` instruction stays.

A `copy` of a literal adds no alias. A later `copy`, `bin`, `un`, `load`, `field`, `call`, or `read` that writes either name drops the alias. The next span starts with an empty table. The rewritten operand positions are the same ones constant propagation rewrites.

Limitation: a `copy` is trusted only until the next label, `goto`, `ifFalse`, or `return` in this span, including on the fall-through after `ifFalse`. Load bases, store bases, and field sources are left unchanged.

## Common subexpressions

Avoid computing the same `bin` twice inside one straight-line span.

The pass walks the whole TAC list. It is not one table for the whole function, and it does not consult a control-flow graph. The table lives for one straight-line span and is cleared at the boundary. Only a `bin` is entered. The key is the operator plus the two operands, names or literals. A later `bin` in that span with the same key becomes a `copy` of the earlier destination. `a + b` and `b + a` are different keys. `un`, `load`, and `field` are not entered.

An instruction that writes a name drops every key whose text contains that name as a substring. A `call` therefore drops a key only when the call's result name occurs in the key text. A `store` drops nothing.

Limitation: the key stores the operands, not the earlier destination, so a later assignment to that temporary leaves the entry in place and a reuse can copy a stale name. Substring invalidation also drops an entry that mentions `main.t10` when `main.t1` is written.

## Dead code

Remove a computation whose value is never read, and remove a scalar `copy` that a later `copy` overwrites.

A temporary is a name whose text after the last `.` is `t` followed by digits (`main.t0`).

- While progress is possible, delete a `copy`, `bin`, `un`, `load`, or `field` that writes a temporary which is not read on any instruction. The destination of a definition is not itself a read, so several unread definitions of one temporary are all deleted. One deletion can make another temporary unread.
- Then one forward scan deletes a `copy` into a non-temporary when a later `copy` writes the same name and, between them, the name is not read and there is no `call`, label, `goto`, `ifFalse`, or `return`.

Preserved: `write`, `param`, `call`, `store`, `return`, `goto`, `ifFalse`, `read`, and labels. A `bin`, `un`, `load`, or `field` that writes a non-temporary is kept. An unused `t = call ...` and an unused `read t` are kept, because `call` and `read` are not pure. An unused `load` or `field` into a temporary is deleted.

Limitation: any read of a temporary keeps every definition of that name, so `t = 1` before `t = 2` before a use of `t` leaves the dead `t = 1` behind. A user `copy` is removed only in the straight-line overwrite above. There is no unreachable-code elimination. Deleting an unread `load` or `field` also drops an index fault that instruction would have raised.

## Loop-invariant code

Run invariant arithmetic once instead of on every iteration of a backward jump.

A loop is a `goto` whose label is at a lower index. The label is the first instruction in the list that carries that name. The range is the label through the `goto`, inclusive. The pass does not read a control-flow graph.

Scanning from that `goto` backward, it selects the latest `bin` or `un` that writes a temporary and whose operands are both invariant. A missing operand is invariant, a literal is invariant, and a name is invariant when the range does not write it. A write is a `copy`, `bin`, `un`, `load`, `field`, `call`, or `read` of that name, or a `store` whose base is that name. The instruction is moved to just before the header label, so the backward `goto` jumps over it. This repeats at most eight times. Each time, the textually earliest backward `goto` that still has a candidate supplies the move.

Limitation: `copy`, `load`, and `field` stay in the loop. A `call` counts as writing only its result, so a name the callee could modify still looks invariant. The pass does not check that the temporary was unread above the computation, so a use-before-def on the first iteration can change. The moved instruction runs even when the body never would, and a hoisted division can fault on a zero-trip loop. Eight moves is the budget for the whole list, and earlier loops spend it first.

## Peephole

Delete a useless `copy` and reduce three arithmetic identities. One forward scan of the list:

- A `copy` whose source and destination are the same name is deleted (`x = x`).
- A `bin` whose right operand is a num becomes a `copy` of the left operand when the operator is `+` with `0`, `-` with `0`, or `*` with `1`. So `x = y + 0`, `x = y - 0`, and `x = y * 1` become `x = y`.

Limitation: the literal must be a num on the right. `0 + y`, `1 * y`, and real `0.0` or `1.0` stay `bin`s. The scan does not revisit a rewritten instruction, so `x = x + 0` becomes `x = x` and that copy remains. Folding and propagation have already finished, so a `copy` this pass creates is not substituted further.

## Out of scope

Bytecode peephole lives in `vm.c` and runs after this optimizer, on the virtual machine's instruction stream. It is not one of the seven passes.
