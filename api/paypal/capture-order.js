import { readJson, send } from '../_lib/http.js';
import { priceCart, fmtIls } from '../_lib/catalog.js';
import { validateCustomer } from '../_lib/customer.js';
import { bindRequest, recordOrderSafe } from '../_lib/orders-store.js';
import { sendOrderEmails } from '../_lib/send-order-email.js';
import { paypalConfigured, accessToken, paypalFetch } from '../_lib/paypal.js';

const done = new Set(); // per-instance guard against double processing; PayPal itself also refuses a second capture

export default async function handler(req, res) {
  bindRequest(req);
  const body = await readJson(req, res);
  if (!body) return;
  if (!paypalConfigured()) return send(res, 503, { error: 'paypal_not_configured' });
  const orderId = typeof body.orderId === 'string' && /^[A-Za-z0-9_-]{5,64}$/.test(body.orderId) ? body.orderId : '';
  if (!orderId) return send(res, 400, { error: 'invalid_order_id' });
  const v = validateCustomer(body.customer);
  if (!v.ok) return send(res, 400, { error: v.error, field: v.field });

  try {
    const token = await accessToken();
    // 1. Read the order back from PayPal (trusted source) and re-price it from OUR catalog.
    const o = await paypalFetch(token, `/v2/checkout/orders/${orderId}`);
    const pu = o.data?.purchase_units?.[0];
    if (!o.ok || !pu) return send(res, 404, { error: 'order_not_found' });
    const orderNumber = pu.invoice_id || pu.custom_id;
    const cart = priceCart((pu.items || []).map((i) => ({ id: i.sku, qty: Number(i.quantity) })));
    if (!cart.ok || pu.amount?.currency_code !== 'ILS' || pu.amount?.value !== fmtIls(cart.total)) {
      console.log(`[paypal capture ${orderNumber}] amount mismatch, not capturing`);
      return send(res, 409, { error: 'amount_mismatch' });
    }
    if (o.data.status === 'COMPLETED') {
      const cap = pu.payments?.captures?.[0];
      // Record only if absent (recordOrderSafe skips existing order numbers).
      await recordOrderSafe({ orderNumber, source: 'paypal', method: 'paypal', paid: true, paypalOrderId: orderId, captureId: cap?.id, customer: v.customer, ...cart });
      return send(res, 200, { ok: true, orderNumber, captureId: cap?.id || null, alreadyCaptured: true });
    }
    if (done.has(orderId)) return send(res, 409, { error: 'already_processing' });
    done.add(orderId);

    // 2. Capture.
    const r = await paypalFetch(token, `/v2/checkout/orders/${orderId}/capture`, { method: 'POST', requestId: `${orderNumber}-capture`, body: {} });
    const cap = r.data?.purchase_units?.[0]?.payments?.captures?.[0];
    const paid = r.ok && r.data?.status === 'COMPLETED' && cap?.status === 'COMPLETED'
      && cap.amount?.currency_code === 'ILS' && cap.amount?.value === fmtIls(cart.total);
    if (!paid) {
      done.delete(orderId);
      console.log(`[paypal capture ${orderNumber}] not completed status=${r.status} name=${r.data?.name || r.data?.status}`);
      return send(res, 402, { error: 'capture_failed', retryable: r.data?.details?.[0]?.issue === 'INSTRUMENT_DECLINED' });
    }

    await recordOrderSafe({ orderNumber, source: 'paypal', method: 'paypal', paid: true, paypalOrderId: orderId, captureId: cap.id, customer: v.customer, ...cart });

    // 3. Notify. Failures here must never fail a paid order.
    try {
      await sendOrderEmails({ orderNumber, method: 'paypal', paid: true, captureId: cap.id, customer: v.customer, ...cart });
    } catch (e) { console.log(`[order ${orderNumber}] email error: ${e?.message}`); }
    return send(res, 200, { ok: true, orderNumber, captureId: cap.id });
  } catch (e) {
    console.log(`[paypal capture] error: ${e?.message}`);
    return send(res, 502, { error: 'paypal_unreachable' });
  }
}
