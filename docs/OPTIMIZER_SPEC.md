# TRACE optimizer

Specified. `opt.c` is not written.

The optimizer reads a TAC list and writes a TAC list. Names, opcodes, and the meaning of the program stay inside the set defined in `TAC_SPEC.md`. The optimizer does not build bytecode.

Each pass prints the list before and after when the driver is asked for the optimized dump. The report uses those pairs.

Passes run in this order. A pass that finds nothing leaves the list unchanged.

1. **Basic blocks and the control-flow graph.** A block starts at a label or at the instruction after a jump, and ends at a jump, a conditional jump, or a return. The graph records the successor of each block. This pass does not delete instructions. It is the map the later passes use.

2. **Constant folding.** A `bin` or `un` whose operands are literals is replaced by a `copy` of the computed literal. Integer division truncates toward zero. Folding `x / 0` or `x % 0` is refused; the instruction stays, and the virtual machine reports the error if that instruction runs.

3. **Constant propagation.** A `copy` of a literal into a name, followed by uses of that name that no other instruction has written, replaces those uses with the literal. The `copy` itself is left for dead-code elimination.

4. **Copy propagation.** The same rule when the copied value is a name rather than a literal.

5. **Common subexpressions, inside one block.** A DAG of `bin` operations in the block records an operator and its two operands. A second `bin` with the same operator and the same operand names reuses the temporary already computed. The DAG is discarded at the block boundary. It is not a second program representation.

6. **Dead code.** A temporary that is written and never read is deleted, together with the instruction that wrote it. A `write`, a `param`, a `call`, a `store`, a `ret`, a jump, and a `read` are never deleted. A store to a variable that is not read before the next store to that same variable, with no call between them, is deleted. A `field` instruction is pure, like `load`. An unused `field` is deleted with the temporary it writes. It is not a call and it is not a store.

7. **Loop-invariant code.** A `bin` or `un` inside a loop whose operands are not assigned anywhere in that loop is moved to the block just before the loop. One instruction is moved once.

8. **Peephole on TAC.** `copy x = x` is deleted. `x = y + 0`, `x = y - 0`, and `x = y * 1` become `copy x = y`, when the literal is `num`.

Machine-dependent cleanup is a peephole on bytecode, specified in `VM_SPEC.md`, and it runs after register allocation. It is not one of the eight passes above.
