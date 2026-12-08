import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { PORT, HOST, LIMITS, STAGES, COMPILER, CLIENT_DIST, compilerExists } from './config.js';
import { runTrace } from './runner.js';
import { runAll } from './pipeline.js';
import { loadExamples } from './examples.js';
import { HttpError } from './errors.js';

const app = express();
app.disable('x-powered-by');
// The JSON body holds the source and stdin; anything larger than both
// limits together is rejected before it is parsed.
app.use(express.json({ limit: LIMITS.maxSourceBytes + LIMITS.maxStdinBytes + 4096 }));

function readBody(body, { needStage }) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'expected a JSON body');
  const { source, stage, stdin = '' } = body;
  if (typeof source !== 'string') throw new HttpError(400, '`source` must be a string');
  if (typeof stdin !== 'string') throw new HttpError(400, '`stdin` must be a string');
  if (Buffer.byteLength(source, 'utf8') > LIMITS.maxSourceBytes) {
    throw new HttpError(413, `source is larger than ${LIMITS.maxSourceBytes} bytes`);
  }
  if (Buffer.byteLength(stdin, 'utf8') > LIMITS.maxStdinBytes) {
    throw new HttpError(413, `stdin is larger than ${LIMITS.maxStdinBytes} bytes`);
  }
  if (source.includes('\0') || stdin.includes('\0')) throw new HttpError(400, 'NUL bytes are not allowed');
  if (needStage && !STAGES.includes(stage)) {
    throw new HttpError(400, `\`stage\` must be one of: ${STAGES.join(', ')}`);
  }
  return { source, stage, stdin };
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    compiler: { path: COMPILER.path, mode: COMPILER.mode, found: compilerExists() },
    limits: LIMITS,
    stages: STAGES,
  });
});

app.get('/api/examples', async (req, res, next) => {
  try {
    res.json({ examples: await loadExamples() });
  } catch (e) {
    next(e);
  }
});

// One stage: { source, stage, stdin } -> { stdout, stderr, exitCode, durationMs, errors, ... }
app.post('/api/compile', async (req, res, next) => {
  try {
    const { source, stage, stdin } = readBody(req.body, { needStage: true });
    res.json(await runTrace(stage, source, stdin));
  } catch (e) {
    next(e);
  }
});

// Every stage in pipeline order, stopping at the first failing phase.
app.post('/api/compile/all', async (req, res, next) => {
  try {
    const { source, stdin } = readBody(req.body, { needStage: false });
    res.json(await runAll(source, stdin));
  } catch (e) {
    next(e);
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: `no route ${req.method} ${req.originalUrl || req.url}` });
});

// After `npm run build`, the same server also serves the UI.
if (fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
  app.use(express.static(CLIENT_DIST));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    res.status(413).json({ error: 'request body is too large' });
    return;
  }
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'request body is not valid JSON' });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
});

app.listen(PORT, HOST, () => {
  const found = compilerExists();
  console.log(`TRACE Studio API on http://${HOST}:${PORT}`);
  console.log(`compiler: ${COMPILER.path} (${COMPILER.mode})${found ? '' : '  <-- NOT FOUND: run `make` in the repository root'}`);
});
