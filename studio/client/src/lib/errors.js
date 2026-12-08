// Parse compiler diagnostics of the shape
//   file:line:col: lexical|syntax|semantic|runtime: message
// The file part can itself contain ':' (a Windows path), so the regex is
// greedy on the file and anchored on the phase word.
const ERROR_RE = /^(.*):(\d+):(\d+): (lexical|syntax|semantic|runtime): (.*)$/;

export function parseErrors(stderr) {
  if (!stderr) return [];
  const out = [];
  for (const raw of stderr.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line) continue;
    const m = ERROR_RE.exec(line);
    if (m) {
      out.push({
        file: m[1],
        line: Number(m[2]),
        col: Number(m[3]),
        phase: m[4],
        message: m[5],
      });
    }
  }
  return out;
}

// Phase order, used to pick the earliest failing phase.
export const ERROR_PHASE_ORDER = ['lexical', 'syntax', 'semantic', 'runtime'];

export function earliestPhase(errors) {
  let best = null;
  for (const e of errors) {
    const i = ERROR_PHASE_ORDER.indexOf(e.phase);
    if (best === null || i < ERROR_PHASE_ORDER.indexOf(best)) best = e.phase;
  }
  return best;
}
