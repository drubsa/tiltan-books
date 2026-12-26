import { readJson, send } from '../_lib/http.js';
import { priceCart } from '../_lib/catalog.js';
import { validateCustomer } from '../_lib/customer.js';
import { bindRequest, recordOrderSafe } from '../_lib/orders-store.js';
import { sendOrderEmails, newOrderNumber } from '../_lib/send-order-email.js';

const METHODS = new Set(['bank_transfer', 'other']);

export default async function handler(req, res) {
  bindRequest(req);
  const body = await readJson(req, res);
  if (!body) return;
  if (body.website) return send(res, 200, { ok: true, orderNumber: newOrderNumber(), totalIls: 0 }); // honeypot
  if (!METHODS.has(body.method)) return send(res, 400, { error: 'invalid_method' });
  const cart = priceCart(body.items);
  if (!cart.ok) return send(res, 400, { error: cart.error });
  const v = validateCustomer(body.customer);
  if (!v.ok) return send(res, 400, { error: v.error, field: v.field });

  const orderNumber = newOrderNumber();
  await recordOrderSafe({ orderNumber, source: 'manual', method: body.method, paid: false, customer: v.customer, ...cart });
  let email = { sent: false };
  try {
    email = await sendOrderEmails({ orderNumber, method: body.method, paid: false, customer: v.customer, ...cart });
  } catch (e) { console.log(`[order ${orderNumber}] email error: ${e?.message}`); }
  return send(res, 200, { ok: true, orderNumber, totalIls: cart.total / 100, emailSent: Boolean(email.sent) });
}
