import { send } from './_lib/http.js';

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(res, 405, { error: 'method_not_allowed' });
  }
  return send(res, 200, {
    paypalConfigured: Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET),
    paypalClientId: process.env.PAYPAL_CLIENT_ID || null,
    paypalEnv: process.env.PAYPAL_ENV || 'sandbox',
    shippingIls: 20,
  });
}
