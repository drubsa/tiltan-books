// Small helpers shared by the serverless handlers (no dependencies).
const MAX_BODY = 32 * 1024;

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Enforces method + parses a JSON body (≤32KB). Returns the body, or null after having replied. */
export async function readJson(req, res, methods = ['POST'], maxBytes = MAX_BODY) {
  if (!methods.includes(req.method)) {
    res.setHeader('Allow', methods.join(', '));
    send(res, 405, { error: 'method_not_allowed' });
    return null;
  }
  const declared = Number(req.headers?.['content-length'] || 0);
  if (declared > maxBytes) { send(res, 413, { error: 'payload_too_large' }); return null; }
  let body = req.body;
  if (body === undefined || body === null || body === '') {
    let raw = '';
    let size = 0;
    try {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) { send(res, 413, { error: 'payload_too_large' }); return null; }
        raw += chunk;
      }
    } catch { send(res, 400, { error: 'bad_request' }); return null; }
    body = raw;
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    if (body.length > maxBytes) { send(res, 413, { error: 'payload_too_large' }); return null; }
    try { body = JSON.parse(body); } catch { send(res, 400, { error: 'invalid_json' }); return null; }
  } else if (JSON.stringify(body).length > maxBytes) { send(res, 413, { error: 'payload_too_large' }); return null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) { send(res, 400, { error: 'invalid_json' }); return null; }
  return body;
}
