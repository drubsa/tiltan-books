import { send } from '../_lib/http.js';
import { guard } from '../_lib/admin-auth.js';

export default function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'method_not_allowed' }); }
  if (!guard(req, res)) return;
  return send(res, 200, { ok: true });
}
