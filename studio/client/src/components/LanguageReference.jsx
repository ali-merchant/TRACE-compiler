// A summary of docs/language-spec.md.

function Code({ children }) {
  return (
    <pre className="mt-1.5 overflow-x-auto rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-[12px] leading-relaxed text-fg-200">
      {children}
    </pre>
  );
}

function Section({ title, children }) {
  return (
    <section className="mb-6">
      <h3 className="mb-2 text-[13px] font-semibold text-accent">{title}</h3>
      <div className="space-y-2 text-[13px] leading-relaxed text-fg-300">{children}</div>
    </section>
  );
}

function Table({ head, rows }) {
  return (
    <div className="overflow-hidden rounded-lg border border-ink-700">
      <table className="w-full text-[12.5px]">
        <thead className="bg-ink-800 text-left text-fg-400">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-1.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-ink-700">
              {r.map((c, j) => (
                <td key={j} className={`px-3 py-1.5 ${j === 0 ? 'font-mono text-fg-100' : 'text-fg-300'}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LanguageReference() {
  return (
    <div>
      <p className="mb-5 text-[13px] leading-relaxed text-fg-400">
        TRACE is a small, statically typed, imperative language for offline inspection of a supplied system-event log. A program is a list
        of variable and function declarations; execution starts at <code className="text-fg-100">fn num main()</code>. Keywords are
        case-sensitive.
      </p>

      <Section title="Types">
        <Table
          head={['Type', 'Values', 'Literal']}
          rows={[
            ['num', 'signed 32-bit integer', '0, 42'],
            ['real', 'double', '1.5 (digits on both sides of .)'],
            ['char', 'one character', "'A', '\\n'"],
            ['text', 'string', '"ok", ""'],
            ['bool', 'truth value', 'yes, no'],
            ['event', 'immutable record', '{ id: 1, … }'],
          ]}
        />
        <p>
          There is no negative literal: <code>-3</code> is unary minus applied to <code>3</code>. <code>1e10</code> is an integer followed
          by a name. Escapes: <code>\n \t \\ \' \"</code>.
        </p>
      </Section>

      <Section title="The event type">
        <p>Every event has the same six fields. Field names are identifiers, not keywords.</p>
        <Table
          head={['Field', 'Type', 'Meaning']}
          rows={[
            ['id', 'num', 'event identifier'],
            ['seq', 'num', 'position in the trace'],
            ['pid', 'num', 'process that acted'],
            ['parent', 'num', 'parent process id'],
            ['op', 'text', 'operation performed'],
            ['target', 'text', 'object acted on'],
          ]}
        />
        <Code>{`event log[2] = {
  { id: 1, seq: 1, pid: 10, parent: 1, op: "spawn", target: "shell" },
  { id: 3, seq: 2, pid: 20, parent: 10, op: "write", target: "/tmp/x" }
};
if (log[i].op == "write" && log[i].parent == 10) { write log[i].id; }`}</Code>
        <p>
          A literal names all six fields once each, in any order, with literal values. Fields are read-only: <code>log[i].op = "x"</code> is
          a syntax error. A field is read from a name or an indexed name only (<code>e.id</code>, <code>log[i].id</code>).
        </p>
      </Section>

      <Section title="Operators and precedence">
        <Table
          head={['Operators (tightest first)', 'Associativity']}
          rows={[
            ['.  (field)', '—'],
            ['!  +  -  (unary)', 'right'],
            ['*  /  %', 'left'],
            ['+  -', 'left'],
            ['>  <  >=  <=  ==  !=', 'left (one level)'],
            ['&&', 'left'],
            ['||', 'left'],
            ['=  (statement only)', 'right'],
          ]}
        />
        <p>
          <b className="text-fg-100">&amp;&amp; and || evaluate both operands</b>: there is no short-circuit. All six comparisons share one
          level, so <code>a &lt; b == c</code> means <code>(a &lt; b) == c</code>. There is no <code>++</code> or <code>--</code>.
          Assignment is a statement: <code>a = b = 1</code> is <code>a = (b = 1)</code>.
        </p>
      </Section>

      <Section title="Declarations">
        <Code>{`num n = 4;           real r = 1.5;
char c = 'A';        text s = "ok";
bool flag = yes;     num count;
num a[3] = {1, 2, 3};   // size is an integer literal; one dimension`}</Code>
      </Section>

      <Section title="Statements">
        <Code>{`if (x < lo) { return lo; } else { return x; }

switch (n) {             // arms do not fall through; no break
  case 0: write 0;
  case 1: write 1;
  default: write n;      // optional, must be last
}

for (i = 0; i < 3; i = i + 1) { sum = sum + a[i]; }
for (; i < 3; ) { … }    // init and step optional, condition required
while (i > 0) { i = i - 1; }
do { spins = spins + 1; } while (spins < 3);`}</Code>
        <p>
          <code>else</code> belongs to the nearest <code>if</code>. A declaration is not a statement, so <code>if (f) num x = 1;</code> is
          not a program.
        </p>
      </Section>

      <Section title="Functions">
        <Code>{`fn num clamp(num lo, num hi, num x) {
  if (x < lo) { return lo; }
  else { return x; }
}

fn num main() {
  write clamp(0, 10, 42);
  return 0;
}`}</Code>
        <p>
          Functions are declared only at program level and return one of the six types (no void). Parameters are scalars, never arrays.
        </p>
      </Section>

      <Section title="Input and output">
        <Code>{`read n;        // n is a variable or an indexed element
write n;       // any expression; prints a newline after it`}</Code>
        <p>
          <code>read</code> takes the next whitespace-separated token from stdin. <code>write</code> prints reals with up to 15 significant
          digits, bools as <code>yes</code>/<code>no</code>.
        </p>
      </Section>

      <Section title="Comments">
        <Code>{`// to the end of the line
/* across lines, not nested */`}</Code>
      </Section>

      <Section title="Keywords">
        <div className="flex flex-wrap gap-1.5 font-mono text-[12px]">
          {['num', 'real', 'char', 'text', 'bool', 'event'].map((k) => (
            <span key={k} className="rounded bg-ink-800 px-1.5 py-0.5 text-syn-type">
              {k}
            </span>
          ))}
          {['fn', 'if', 'else', 'switch', 'case', 'default', 'for', 'while', 'do', 'return', 'read', 'write'].map((k) => (
            <span key={k} className="rounded bg-ink-800 px-1.5 py-0.5 text-syn-keyword">
              {k}
            </span>
          ))}
          {['yes', 'no'].map((k) => (
            <span key={k} className="rounded bg-ink-800 px-1.5 py-0.5 text-syn-bool">
              {k}
            </span>
          ))}
        </div>
      </Section>
    </div>
  );
}
