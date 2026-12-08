// Same rule as client/src/lib/errors.js. Diagnostics have the shape
//   file:line:col: lexical|syntax|semantic|runtime: message
const ERROR_RE = /^(.*):(\d+):(\d+): (lexical|syntax|semantic|runtime): (.*)$/;

export function parseErrors(stderr) {
  const out = [];
  if (!stderr) return out;
  for (const raw of stderr.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const m = ERROR_RE.exec(line);
    if (m) {
      out.push({ line: Number(m[2]), col: Number(m[3]), phase: m[4], message: m[5] });
    }
  }
  return out;
}

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
