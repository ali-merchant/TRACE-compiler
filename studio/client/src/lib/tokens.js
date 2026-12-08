import { tokenCategory } from './constants.js';

// --tokens prints one token per line: `line:col NAME spelling`.
// The spelling may contain spaces (a string literal), so only the first two
// fields are split off.
const TOKEN_RE = /^(\d+):(\d+) ([A-Z_]+) ?(.*)$/;

export function parseTokens(stdout) {
  const tokens = [];
  if (!stdout) return tokens;
  const lines = stdout.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (!line) continue;
    const m = TOKEN_RE.exec(line);
    if (!m) continue;
    tokens.push({
      index: tokens.length,
      line: Number(m[1]),
      col: Number(m[2]),
      type: m[3],
      value: m[4],
      category: tokenCategory(m[3]),
    });
  }
  return tokens;
}

export function tokenStats(tokens) {
  const byCategory = {};
  for (const t of tokens) byCategory[t.category] = (byCategory[t.category] || 0) + 1;
  return byCategory;
}
