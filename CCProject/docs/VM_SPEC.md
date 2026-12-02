# TRACE virtual machine

The code generator reads optimized TAC and emits bytecode for this machine. A small interpreter runs that bytecode. The assignment's target is this machine. TRACE does not emit host assembly. This phase is implemented in `vm.c`. The behavior below is the specification.

## Values

Every value occupies one slot. A slot holds a `num` (32-bit signed), a `real`, a `char`, a `bool` (`0` or `1`), or a pointer to a `text` or to an array. The interpreter tags the slot so a `num` and a `real` are not mixed at run time. Semantic analysis is supposed to make that mix unreachable. If it appears, the interpreter stops with a `runtime` error.

An array is a length followed by that many slots. The length is fixed at the declaration. An index below `0` or at least the length stops the program with `runtime: index out of range`.

A `text` is a pointer to bytes. String literals point at the literal pool. `text + text` allocates a new buffer. The machine frees every buffer when the program halts.

An `event` occupies one slot. The slot holds a pointer to a block of six tagged slots, in order: `id`, `seq`, `pid`, `parent`, `op`, `target`. The first four are `num`. The last two are `text`. The block is immutable after the literal is built. An uninitialized `event` is a null pointer. A field load through null stops with `runtime: uninitialized event`. Copying an event copies the pointer. The TAC opcode `field` becomes `aload` of that block with a constant index from 0 through 5. There is no separate event bytecode opcode.

## Memory

Globals live in a global table, one slot per global, addressed by the TAC name.

A call pushes a frame: the return address, the parameter slots, the local slots, and the spill slots. Parameters arrive in the order of the `param` instructions. The callee copies them into the parameter slots. Locals and array elements that were not initialized are zero, `0.0`, `'\0'`, `no`, or an empty text, matching the type.

`R0` receives the value of a `ret`. The caller copies `R0` into the TAC destination of the `call`.

## Registers

Eight registers, `R0` through `R7`.

Allocation walks the TAC of one function. Each temporary and each local that is not a memory-only array claims the lowest free register. If none is free, it claims the next spill slot in the frame. An array base is a pointer in a register or a spill slot; the elements stay in the array block.

This is not graph coloring. The cost of a spill is the `load` or `store` inserted around the instruction that needs the value.

`R0` may be chosen like any other register. Across a `call`, the allocator treats every register as overwritten, then places the return value in `R0`.

## Bytecode

| Instruction | Cost | Effect |
| --- | --- | --- |
| `mov rd, rs` | 1 | copy a register |
| `movi rd, imm` | 1 | load a literal |
| `load rd, slot` | 3 | slot is a global, a local, or a spill |
| `store slot, rs` | 3 | |
| `aload rd, rb, ri` | 3 | element; checks the length |
| `astore rb, ri, rs` | 3 | element; checks the length |
| `add rd, rs, rt` | 1 | also `sub`. `mul` costs 2. `div` and `mod` cost 3 |
| `neg rd, rs` | 1 | unary minus. `not` is the same cost |
| `cmp.op rd, rs, rt` | 1 | `op` is `lt gt le ge eq ne`; `rd` becomes `0` or `1` |
| `jmp L` | 1 | |
| `jz rd, L` | 1 | jump if `rd` is `0`. `jnz` is the same cost |
| `param rs` | 1 | |
| `call name, n` | 2 | `n` parameter slots were just filled |
| `ret` | 1 | |
| `read rd` | 3 | one token from stdin, parsed as the destination type |
| `write rs` | 3 | then a newline |
| `halt` | 1 | |

A TAC `&&` is a `mul` of two bools, which are `0` or `1`. A TAC `||` is an `add` of the two bools, then `cmp.ne` of that sum against `0`, so the result is still `0` or `1`. Both operands are already values. The cost is the sum of those instructions.

The code generator prints the bytecode and the total cost. That total is the instruction-cost figure for the report.

## Print format

`write` prints `num` in decimal, `real` with a decimal point, `char` as one character, `text` as its characters, and `bool` as `yes` or `no`. Then it prints a newline. Tests match this byte for byte.

`read` takes one whitespace-separated token. A token that is not a value of the destination type is `runtime: bad input`, and the program stops.

## Peephole

After allocation, delete `mov rd, rd`. Replace `mov rd, rs` followed by a use of `rs` that can see `rd` only when the rewrite is inside one block and `rs` dies at that `mov`. If that second rewrite is not implemented, this version still deletes `mov rd, rd`. The report shows one deleted move.
