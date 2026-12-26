import { send } from '../_lib/http.js';
import { adminHeaders, sessionCookie, sameOrigin } from '../_lib/admin-auth.js';

export default async function handler(req, res) {
  adminHeaders(res);
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { error: 'method_not_allowed' }); }
  if (!sameOrigin(req)) return send(res, 403, { error: 'bad_origin' });
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
  return send(res, 200, { ok: true });
}
