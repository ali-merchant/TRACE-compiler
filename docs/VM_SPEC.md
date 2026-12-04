# TRACE virtual machine

The code generator in `vm.c` reads TAC and emits bytecode. The interpreter in the same file runs that bytecode. TRACE does not emit host assembly. This page is what that file does.

## Values

Every value is one tagged slot. The tag is a `num` (32-bit signed), a `real`, a `char`, a `bool` (`0` or `1`), `text`, an array, or an event. The payload lives in the same slot: the number, the real, the character, the bool, a pointer to text bytes, a pointer to an array block, or a pointer to an event block.

An array block is a length and that many slots. The length is the length from the declaration. An index below `0` or at least the length stops the program with `runtime: index out of range`. The index must be a `num`.

A `text` value is a pointer to bytes. A string literal points at the bytes stored on its `movi`. `text + text` allocates a new buffer. `read` into a `text` allocates another. `vm_free` frees those buffers. The driver calls `vm_free` after a run and after printing the listing.

An `event` occupies one slot. The slot holds a pointer to a block of six tagged slots, in order: `id`, `seq`, `pid`, `parent`, `op`, `target`. The first four are `num`. The last two are `text`. The block is filled when the literal is built. No bytecode writes an event field. `astore` requires an array, and an event base is `runtime: type error`. An uninitialized `event` is a null pointer. A field load through null stops with `runtime: uninitialized event`. Copying an event copies the pointer. The TAC opcode `field` becomes `aload` of that block. The constant index is `id` 0, `seq` 1, `pid` 2, `parent` 3, `op` 4, `target` 5. An index outside `0` through `5` is `runtime: index out of range`. There is no event opcode.

## Memory

Globals, locals, parameters, and temporaries are memory slots. The generator loads a slot into a scratch register and stores the result back. A variable has no home register.

Globals live in one table on the image, one slot per global, addressed by the TAC name (`g.name`).

A `call` pushes a frame. The frame holds the return address, the parameter slots, the local slots, the temporary slots, and eight registers. There are no spill slots. A name the symbol table does not know, which is how a TAC temporary appears, is still a slot in that frame. The slot is created as a `num`. A store copies the register into the slot, so a real or a bool computed into a temporary keeps the tag of the register. The one conversion on store is a `num` written into a slot whose symbol type is `real`: the slot becomes the same number as a `real`. The same conversion applies to a `real` array element and to a `real` parameter.

Parameters are pushed by `param`, left to right, on a value stack. The `call` pops them and copies argument `i` into parameter slot `i`. Locals, temporaries, and array elements start as `0`, `0.0`, `'\0'`, `no`, an empty text, or a null event, matching the slot. An array slot holds the base. The elements stay in the array block. Loading an array or an event copies the pointer.

`ret` reads `R0` of the callee and writes that value into the caller's `R0`. On a TAC `call`, the instruction `ret` returns to is the store of that register into the call's destination.

## Registers

Each frame has eight registers, `R0` through `R7` (`Val reg[8]`).

The generator uses `R0`–`R3` only. The roles are fixed. It does not walk the TAC looking for a free register. It does not allocate a spill slot. This is not graph coloring.

- `R0` is the result of a binary operation, a unary operation, an array load, a field load, and `read`. `ret` places its operand in `R0`. A `call` leaves the returned value in the caller's `R0`, and the store after the call writes that register.
- `R1` is the left operand, the condition tested by `jz`, the base address of `aload` and `astore`, the source of `param`, and the source of `write`. The `||` sequence then overwrites `R1` with the constant `0`.
- `R2` is the right operand or the index.
- `R3` is the sum used for `||`, and the value operand of `astore`.

`R4`, `R5`, `R6`, and `R7` exist in the interpreter because the frame array has eight slots. The generator never reads or writes them. They are unused. They are not allocated.

## What the generator emits

- `copy`: load the source into `R0`, store `R0`.
- Unary `!` or `-`: load the operand into `R1`, compute `not` or `neg` into `R0`, store `R0`. Unary `+` is `mov R0, R1`, then that store.
- A binary operator other than `||`: load the left operand into `R1` and the right into `R2`, compute into `R0`, store `R0`. `&&` is `mul`.
- `||`: load `R1` and `R2`, `add R3, R1, R2`, `movi R1, 0`, `cmp.ne R0, R3, R1`, store `R0`.
- Array `load` and `field`: base in `R1`, index in `R2`, `aload R0, R1, R2`, store `R0`.
- Array `store`: base in `R1`, index in `R2`, value in `R3`, `astore R1, R2, R3`.
- `param`: load the source into `R1`, `param R1`.
- `call`: `call name, n`, then store `R0` into the destination. The store is the instruction `ret` returns to.
- `ret`: load the operand into `R0`, then `ret`.
- `read`: `read R0`, store `R0`. The `read` carries the destination type.
- `write`: load the source into `R1`, `write R1`.
- `ifz`: load the condition into `R1`, `jz R1, L`.
- `goto` is `jmp`. A TAC label is a bytecode label.

Instructions before the first `@` label are the global initializers. After those instructions the generator emits this startup sequence and then the function bodies:

```text
call main, 0
halt
```

Nothing is emitted between that call and `halt`.

## Bytecode

The listing prints one instruction per line, then `cost N`. `N` is the sum of the costs below after identity moves have been removed. A label is printed as `name:` and costs 0. A function entry is the label `@name`. Other labels keep the TAC name (`main.L0`).

| Instruction | Cost | Effect |
| --- | --- | --- |
| `mov rd, rs` | 1 | `rd = rs`. With no frame, this does nothing |
| `movi rd, imm` | 1 | `rd` becomes the literal, including an event literal. Creates a frame when none exists |
| `load rd, slot` | 3 | `rd` becomes that global or frame slot. An unknown name is `runtime: unknown name`. Creates a frame when none exists |
| `store slot, rs` | 3 | the slot becomes `rs`, with the `num`-to-`real` conversion above. An unknown name is `runtime: unknown name` |
| `aload rd, rb, ri` | 3 | `rd` becomes the array element or the event field at index `ri` |
| `astore rb, ri, rv` | 3 | the array element at index `ri` becomes `rv`. A base that is not an array is `runtime: type error` |
| `add rd, rs, rt` | 1 | `rd = rs + rt`. `sub` costs 1. `mul` costs 2. `div` and `mod` cost 3 |
| `neg rd, rs` | 1 | `rd = -rs` for a `num` or a `real`. `not rd, rs` costs 1 and writes a `bool` |
| `cmp.op rd, rs, rt` | 1 | `op` is `lt`, `gt`, `le`, `ge`, `eq`, or `ne`. `rd` becomes a `bool` |
| `jmp L` | 1 | continue at label `L` |
| `jz rd, L` | 1 | continue at `L` when `rd` is false |
| `param rs` | 1 | push `rs` |
| `call name, n` | 2 | pop `n` values, push a frame, copy the arguments into the parameter slots, continue at `@name` |
| `ret` | 1 | free the callee frame, write its `R0` into the caller's `R0`, continue at the return address |
| `read rd` | 3 | parse one stdin token as the instruction's type and write it to `rd` |
| `write rs` | 3 | print `rs`, then a newline |
| `halt` | 1 | stop the interpreter |

`add` of two texts allocates the concatenation. `mul` of two bools is `&&`: the result bool is true only when both operands are true. `add` of two bools yields a `num` `0`, `1`, or `2`. That is the sum `||` compares.

Two `num` operands use integer `add`, `sub`, `mul`, `div`, and `mod`. `div` of two nums is C integer division, toward zero. `mod` of two nums is the C `%` remainder. If either operand is `real`, `add`, `sub`, `mul`, and `div` produce a `real`. `mod` of a `real` is `runtime: type error`. `div` or `mod` by zero is `runtime: division by zero`. Any other operand mix on these operators is `runtime: type error`.

`neg` accepts a `num` or a `real`. `not` writes the inverse of the truth test below.

`cmp` writes a bool. If either operand is `text`, every operator other than `ne` is string equality and `ne` is the opposite. A null text pointer compares as an empty string. Otherwise if either operand is `char`, every operator other than `ne` is equality of the character codes. Otherwise if either operand is `bool`, every operator other than `ne` is equality of the truth values. Otherwise the operands are compared as numbers, in floating point when either is `real`, with `lt`, `gt`, `le`, `ge`, `eq`, and `ne`.

A value is true when a `real` is not `0.0`, a `bool` is not `0`, or, for any other tag, the `num` field is not `0`. `jz` jumps when the value is false under that test. `not` writes the opposite bool. TAC `ifz` is lowered with `jz`. `jz` is the conditional branch.

A TAC `&&` is the `mul` of the two bools. A TAC `||` is the `add` into `R3`, the `movi` of `0` into `R1`, and `cmp.ne` of that sum against `R1`, so the stored result is still a bool `0` or `1`. Both operands are loaded before the operator. The cost of either operator is the sum of every instruction emitted for it, including those loads and the store.

The `param` stack holds 256 values. A `call` accepts at most 64 arguments. A `param` that does not fit, a `call` with more than 64 arguments, a `call` with fewer stacked values than `n`, or a `call` whose function or `@name` label is missing, is `runtime: type error`.

`ret` with no frame stops the interpreter successfully. When `main` returns to the startup `halt`, the returned value is written to `R0` of the caller frame. If the startup code had not yet created a frame, `ret` creates an empty one and puts the value there. `halt` does not read `R0`. A `jmp` to a missing label sets the program counter to `-1`, and the interpreter then stops successfully. `jz` looks up its label only when the condition is false, so a missing label stops the interpreter only on a taken branch. Running off the end of the bytecode also stops successfully.

Runtime diagnostics are `file:line:col: runtime: message`. The location is the one stored on the bytecode instruction. A missing file name is `<input>`.

## Print format

`write` prints `num` in decimal. It prints `real` with `%.15g`, and if that text has no decimal point and no exponent it appends `.0`. It prints `char` as one character, `text` as its bytes, and `bool` as `yes` or `no`. Then it prints a newline.

`read` takes one whitespace-separated token. A `num` must be a base-10 integer in the signed 32-bit range, and the whole token must be consumed. A `real` must contain a `.`, and the whole token must parse as a floating-point number. A `char` must be one byte. A `bool` must be `yes` or `no`. A `text` is that token, copied. End of input, or a token that does not match the type, is `runtime: bad input`, and the program stops.

## Identity moves

After generation, every `mov rd, rd` is dropped. A dropped move is not included in the cost. The generator emits no `mov rd, rd`. Unary `+` remains `mov R0, R1` and is kept.

If a move was dropped, the listing prints one line per move after the cost. The register in the line is the `rd` of that move, and `rs` is the same register:

```text
peephole: deleted mov Rd, Rd
```

The line is printed only when a move was dropped. The generator's startup sequence does not produce one. No other peephole runs.
