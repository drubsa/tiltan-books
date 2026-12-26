import { readJson, send } from '../_lib/http.js';
import { guard } from '../_lib/admin-auth.js';
import { bindRequest, storageConfigured, listOrders, updateOrder, saveNewOrder, buildOrder, STATUSES } from '../_lib/orders-store.js';
import { priceCart } from '../_lib/catalog.js';
import { newOrderNumber } from '../_lib/send-order-email.js';

const METHODS = ['paypal', 'bank_transfer', 'other'];
// eslint-disable-next-line no-control-regex
const clean = (v, max, multi = false) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(multi ? /[ \t]+/g : /\s+/g, ' ').trim().slice(0, max) : '');

export default async function handler(req, res) {
  bindRequest(req);
  const mutating = req.method !== 'GET';
  if (!guard(req, res, { mutating })) return;
  if (!storageConfigured()) {
    if (req.method === 'GET') return send(res, 200, { configured: false, orders: [], counts: {} });
    return send(res, 503, { error: 'storage_not_configured' });
  }
  try {
    if (req.method === 'GET') {
      const orders = await listOrders();
      const counts = { total: orders.length };
      for (const s of STATUSES) counts[s] = orders.filter((o) => o.status === s).length;
      return send(res, 200, { configured: true, orders, counts });
    }
    const body = await readJson(req, res, ['PATCH', 'POST'], 16 * 1024);
    if (!body) return;
    if (req.method === 'PATCH') {
      const patch = {};
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) return send(res, 400, { error: 'invalid_status' });
        patch.status = body.status;
      }
      if (body.adminNotes !== undefined) {
        if (typeof body.adminNotes !== 'string' || body.adminNotes.length > 2000) return send(res, 400, { error: 'invalid_notes' });
        patch.adminNotes = body.adminNotes;
      }
      if (body.paymentStatus !== undefined) {
        if (!['paid', 'pending'].includes(body.paymentStatus)) return send(res, 400, { error: 'invalid_payment_status' });
        patch.paymentStatus = body.paymentStatus;
      }
      if (!Object.keys(patch).length) return send(res, 400, { error: 'nothing_to_update' });
      const order = await updateOrder(String(body.orderNumber || ''), patch);
      if (!order) return send(res, 404, { error: 'order_not_found' });
      return send(res, 200, { ok: true, order });
    }
    // POST: manual (phone) order
    const cart = priceCart(body.items);
    if (!cart.ok) return send(res, 400, { error: cart.error });
    const c = body.customer || {};
    const customer = { name: clean(c.name, 80), email: clean(c.email, 120).toLowerCase(), phone: clean(c.phone, 30), address: clean(c.address, 160), city: clean(c.city, 60), zip: clean(c.zip, 12), notes: clean(c.notes, 500, true) };
    if (customer.name.length < 2) return send(res, 400, { error: 'invalid_name', field: 'name' });
    const method = METHODS.includes(body.paymentMethod) ? body.paymentMethod : 'other';
    if (body.shipping !== undefined) {
      const sh = Number(body.shipping);
      if (!Number.isFinite(sh) || sh < 0 || sh > 500) return send(res, 400, { error: 'invalid_shipping' });
      cart.shipping = Math.round(sh * 100);
      cart.total = cart.subtotal + cart.shipping;
    }
    const order = buildOrder({ orderNumber: newOrderNumber(), source: 'admin', method, paid: body.paymentStatus === 'paid', customer, adminNotes: clean(body.adminNotes, 2000, true), ...cart });
    await saveNewOrder(order);
    return send(res, 201, { ok: true, order });
  } catch (e) {
    console.log(`[admin orders] ${req.method} error: ${e?.message}`);
    return send(res, 502, { error: 'storage_error' });
  }
}
