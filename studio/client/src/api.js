// Thin client for the TRACE Studio server. In development Vite proxies
// /api to the server on port 5174.

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      ...options,
      headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('Cannot reach the TRACE Studio server. Is `npm run dev` running?');
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const msg = body?.error || `Server responded ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.details = body;
    throw err;
  }
  return body;
}

export function fetchHealth(signal) {
  return request('/api/health', { signal });
}

export function fetchExamples(signal) {
  return request('/api/examples', { signal }).then((b) => b.examples || []);
}

export function compileAll(source, stdin, signal) {
  return request('/api/compile/all', {
    method: 'POST',
    body: JSON.stringify({ source, stdin }),
    signal,
  });
}

export function compileStage(source, stage, stdin, signal) {
  return request('/api/compile', {
    method: 'POST',
    body: JSON.stringify({ source, stage, stdin }),
    signal,
  });
}
