import { readJson, send } from '../_lib/http.js';
import { priceCart, fmtIls } from '../_lib/catalog.js';
import { validateCustomer } from '../_lib/customer.js';
import { newOrderNumber } from '../_lib/send-order-email.js';
import { paypalConfigured, accessToken, paypalFetch } from '../_lib/paypal.js';

export default async function handler(req, res) {
  const body = await readJson(req, res);
  if (!body) return;
  if (!paypalConfigured()) return send(res, 503, { error: 'paypal_not_configured' });
  const cart = priceCart(body.items);
  if (!cart.ok) return send(res, 400, { error: cart.error });
  const v = validateCustomer(body.customer);
  if (!v.ok) return send(res, 400, { error: v.error, field: v.field });
  const c = v.customer;
  const orderNumber = newOrderNumber();
  try {
    const token = await accessToken();
    const r = await paypalFetch(token, '/v2/checkout/orders', {
      method: 'POST',
      requestId: `${orderNumber}-create`,
      body: {
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: 'default',
          invoice_id: orderNumber,
          custom_id: orderNumber,
          description: 'הזמנה מתלתן הוצאה לאור',
          amount: {
            currency_code: 'ILS',
            value: fmtIls(cart.total),
            breakdown: {
              item_total: { currency_code: 'ILS', value: fmtIls(cart.subtotal) },
              shipping: { currency_code: 'ILS', value: fmtIls(cart.shipping) },
            },
          },
          items: cart.lines.map((l) => ({
            name: l.title.slice(0, 127),
            sku: l.id,
            quantity: String(l.qty),
            category: 'PHYSICAL_GOODS',
            unit_amount: { currency_code: 'ILS', value: fmtIls(l.unit) },
          })),
          shipping: {
            type: 'SHIPPING',
            name: { full_name: c.name.slice(0, 300) },
            address: {
              address_line_1: c.address.slice(0, 300),
              admin_area_2: c.city.slice(0, 120),
              ...(c.zip ? { postal_code: c.zip } : {}),
              country_code: 'IL',
            },
          },
        }],
        application_context: {
          brand_name: 'תלתן הוצאה לאור',
          locale: 'he-IL',
          user_action: 'PAY_NOW',
          shipping_preference: 'SET_PROVIDED_ADDRESS',
        },
      },
    });
    if (!r.ok || !r.data?.id) {
      console.log(`[paypal create ${orderNumber}] failed status=${r.status} name=${r.data?.name}`);
      return send(res, 502, { error: 'paypal_create_failed' });
    }
    return send(res, 200, { id: r.data.id, orderNumber });
  } catch (e) {
    console.log(`[paypal create ${orderNumber}] error: ${e?.message}`);
    return send(res, 502, { error: 'paypal_unreachable' });
  }
}
