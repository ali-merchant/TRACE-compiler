const PHASES = [
  {
    n: 1,
    name: 'Lexer',
    file: 'custom.l (Flex)',
    flag: '--tokens',
    text: 'Reads characters and groups them into tokens: keywords, names, literals, operators. Whitespace and both comment forms are discarded. Each token keeps its line and column, which is how every later error can point at the source.',
  },
  {
    n: 2,
    name: 'Parser',
    file: 'custom.y (Bison), ast.c',
    flag: '--ast',
    text: 'A bottom-up LALR parser checks the token stream against the grammar and builds the abstract syntax tree. The matched/unmatched split resolves the dangling else; precedence layers fix how operators bind.',
  },
  {
    n: 3,
    name: 'Semantic analysis',
    file: 'sem.c',
    flag: 'inside --tac',
    text: 'Walks the tree with a symbol table: names must be declared before use and not twice in one block, types must match, calls must pass the right number of arguments, event fields must exist.',
  },
  {
    n: 4,
    name: 'Three-address code',
    file: 'tac.c',
    flag: '--tac',
    text: 'Lowers the checked tree to a flat list of simple instructions with at most one operator each, using temporaries (main.t0) and labels (main.L0) for control flow.',
  },
  {
    n: 5,
    name: 'Optimizer',
    file: 'opt.c',
    flag: '--opt',
    text: 'Seven passes, in order, once each: constant folding, constant propagation, copy propagation, common subexpressions, dead code, loop-invariant code and peephole.',
  },
  {
    n: 6,
    name: 'Bytecode',
    file: 'vm.c (vm_compile)',
    flag: '--asm',
    text: 'Turns the optimized TAC into register bytecode (R0–R3). Every instruction has a fixed cost from the VM specification; the listing ends with the total.',
  },
  {
    n: 7,
    name: 'Virtual machine',
    file: 'vm.c (vm_exec)',
    flag: '--run',
    text: 'Interprets the bytecode with frames, tagged values and a parameter stack. Runtime faults (division by zero, index out of range, bad input) stop the program with a runtime diagnostic.',
  },
];

export default function About() {
  return (
    <div className="text-[13px] leading-relaxed text-fg-300">
      <p className="mb-4">
        <b className="text-fg-100">TRACE Studio</b> is a visual front end for the TRACE compiler. It does not compile anything itself: every
        view shows what the real <code>trace</code> binary printed for your program.
      </p>

      <div className="mb-5 overflow-x-auto rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-[11.5px] whitespace-nowrap text-fg-400">
        source → tokens → AST → checked AST → TAC → optimized TAC → bytecode → VM
      </div>

      <ol className="relative mb-6 space-y-4 border-l border-ink-600 pl-5">
        {PHASES.map((p) => (
          <li key={p.n} className="relative">
            <span className="absolute top-0 -left-[31px] grid h-5 w-5 place-items-center rounded-full border border-accent/50 bg-ink-850 font-mono text-[10px] text-accent">
              {p.n}
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold text-fg-100">{p.name}</span>
              <span className="font-mono text-[11px] text-fg-500">{p.file}</span>
              <span className="ml-auto rounded bg-ink-800 px-1.5 font-mono text-[11px] text-accent">{p.flag}</span>
            </div>
            <p className="mt-0.5 text-fg-400">{p.text}</p>
          </li>
        ))}
      </ol>

      <h3 className="mb-2 text-[13px] font-semibold text-accent">How the Studio talks to the compiler</h3>
      <ul className="mb-5 list-disc space-y-1.5 pl-5 text-fg-400">
        <li>
          Your program is written to a temporary file and the server runs <code>trace --tokens</code>, <code>--ast</code>,{' '}
          <code>--tac</code>, <code>--opt</code>, <code>--asm</code> and <code>--run</code> in that order, each as its own process. It
          stops at the first one that fails, so later phases show as skipped.
        </li>
        <li>
          Phase times are the wall-clock time of each process, which includes re-running the earlier phases. Semantic analysis has no flag
          of its own, so it shares the <code>--tac</code> time.
        </li>
        <li>Errors are read from the compiler's own <code>file:line:col: phase: message</code> lines.</li>
        <li>
          The VM has no step or trace mode, so the Studio does not animate execution. The bytecode charts are drawn from the{' '}
          <code>--asm</code> listing.
        </li>
        <li>
          The unoptimized bytecode cost in Compare is an estimate made with the code-generation rules of VM_SPEC.md. It is shown only when
          the same rules reproduce the compiler's real cost for the optimized code.
        </li>
      </ul>

      <h3 className="mb-2 text-[13px] font-semibold text-accent">Keyboard</h3>
      <ul className="space-y-1 text-fg-400">
        <li>
          <span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> compile and run (<span className="kbd">⌘</span> on macOS)
        </li>
        <li>
          <span className="kbd">←</span> <span className="kbd">→</span> step through optimizer passes
        </li>
        <li>
          <span className="kbd">Esc</span> close this panel
        </li>
      </ul>
    </div>
  );
}
