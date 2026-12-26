import { readJson, send } from '../_lib/http.js';
import { adminConfigured, adminHeaders, passwordOk, makeToken, sessionCookie, sameOrigin, clientIp, rateLimited, recordFailure, clearFailures } from '../_lib/admin-auth.js';

export default async function handler(req, res) {
  adminHeaders(res);
  const body = await readJson(req, res, ['POST'], 2048);
  if (!body) return;
  if (!adminConfigured()) return send(res, 503, { error: 'admin_not_configured' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'bad_origin' });
  const ip = clientIp(req);
  if (rateLimited(ip)) { res.setHeader('Retry-After', '900'); return send(res, 429, { error: 'too_many_attempts' }); }
  if (!passwordOk(body.password)) {
    recordFailure(ip);
    await new Promise((r) => setTimeout(r, 800));
    return send(res, 401, { error: 'wrong_password' });
  }
  clearFailures(ip);
  res.setHeader('Set-Cookie', sessionCookie(req, makeToken()));
  return send(res, 200, { ok: true });
}
