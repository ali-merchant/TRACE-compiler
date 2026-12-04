# TRACE compiler

4 Dec 2026. The work is in this repository.

TRACE is a small statically typed imperative language for offline inspection of a supplied system-event log. A program uses ordinary declarations, expressions, conditions, loops, functions, and arrays. It does not watch a live system, and it is not an intrusion detector. The types are `num`, `real`, `char`, `text`, `bool`, and `event`.

The group's first freeze, v1.0, allowed only the five scalar types. The investigation language needed one domain record, so v1.1 added exactly three things: the type `event`, an event literal of six named fields, and `.` field reads. The fields are `id`, `seq`, `pid`, and `parent`, each a `num`, then `op` and `target`, each a `text`. Field names are identifiers, so a variable may still be called `id` or `op`. A field is not an lvalue. The record is immutable. `tests/03_events.lang` is the program that uses the type.

The group also decided that `&&` and `||` evaluate both operands. They are not short-circuit jumps. Both sides run, which keeps the lowering uniform, and a side effect on the right still happens. `&&` binds tighter than `||`, and both associate to the left. In the virtual machine the two operands are loaded first. `&&` is a multiply of the two bools. `||` is an add of the two bools, then a compare-not-equal against 0, so the stored result is still 0 or 1. There is no jump between the operands.

## The seven phases

All seven phases are in this tree. The specification is `docs/language-spec.md`. The lexer is `custom.l`. The parser is `custom.y`, the real grammar, linked by the Makefile with `-DTRACE_LINK_PARSER`. Semantic analysis is `sem.c`. Three-address code is `tac.c`. The optimizer is `opt.c`. The virtual machine is `vm.c`.

One driver, `trace`, runs that pipeline. The flags are `--tokens`, `--ast`, `--tac`, `--opt`, `--asm`, and `--run`. Bison reports no conflicts.

Seven passes in the optimizer can rewrite a program: constant folding, constant propagation, copy propagation, common subexpressions, dead code, loop-invariant code, and a peephole on the three-address code. `--opt` also prints a heading named "basic blocks". That heading is a null dump. The listing under it is left as it was, and no control-flow graph is built.

## What the programs print

`./trace --run tests/01_precedence.lang` prints 1. `n` starts at 0, and the expression is `(n + 1) - (((2 * 3) / 1) % 2)`, which equals 1. `tests/02_investigate.lang` prints 2. Its values are 12, 45, 90, 23, and 88, the threshold is 80, and the two entries above that threshold are 90 and 88. `tests/03_events.lang` prints 3, the `id` of the record whose `op` is `"write"` and whose `parent` is 10.

`tests/parser_calls.lang` prints 0, 7, and 3. `tests/00_acceptance.lang` is parsed and not run, because it calls `read`. After the identity move was removed, the `--asm` costs on the three oracles are 57, 128, and 163.

## Folding one multiply

The precedence program is the place to watch a pass do one real thing. The source is `n = n + 1 - 2 * 3 / 1 % 2`, with `n` initialized to 0. Before any rewrite, the three-address code contains `main.t1 = 2 * 3`.

Constant folding rewrites that instruction to `main.t1 = 6` and changes nothing else in the pass. Constant propagation then rewrites `main.t2 = main.t1 / 1` into `main.t2 = 6 / 1`. The division stays a division. Copy propagation changes `write main.n` into `write main.t4`. Dead code deletes the unused `main.t1 = 6`. Common subexpressions, loop-invariant code, and the TAC peephole do not change this program. The run still prints 1. The division of 6 by 1, the remainder, and the subtraction are still in the code.

## Registers

Every named value is a memory slot. The generator loads a slot into a scratch register and stores the result back. It does not search for a free register, and it does not spill.

`R0` holds a result, the value of a return, and the value a call leaves for the following store. `R1` holds a left operand, a condition, a base, a parameter, or the value written. `R2` holds a right operand or an index. `R3` holds the sum for `||` and the value stored into an array. The frame array has eight slots, so `R4` through `R7` exist in the interpreter. The generator never uses them.

Startup is `call main, 0` and then `halt`, with nothing between them. No `mov R0, R0` is emitted. An identity move would be deleted if one appeared. The three oracles do not produce one.

## Contributions

Ali (`ali-merchant`) committed the boilerplate, then the lexer, tests, and the original documents, merged Maryam's parser branch, and put the full compiler at the repository root. Maryam (`Maryam1318`) added the AST structures and implemented the parser and AST. Haris (`mUxKen-chin`) committed a snapshot of the whole tree, including the later phases, with the subject `CCProject` and no further message.

Who wrote semantic analysis, three-address code, the optimizer, and the virtual machine is not settled by those commits, because both the snapshot and the move to the repository root contain those files. The group should confirm that split.
