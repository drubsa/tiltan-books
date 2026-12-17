// Authoritative catalog + pricing. Prices are NEVER taken from the client.
// Money is handled in agorot (integers) to avoid floating-point drift.
import books from '../../src/data/books.json' with { type: 'json' };

export const SHIPPING_ILS = 20;
export const MAX_LINES = 30;
export const MAX_QTY = 99;

const byId = new Map(books.map((b) => [String(b.id), b]));
const toAgorot = (ils) => Math.round(Number(ils) * 100);
export const fmtIls = (agorot) => (agorot / 100).toFixed(2);

/** Returns { ok:true, lines, subtotal, shipping, total } (all agorot) or { ok:false, error }. */
export function priceCart(items) {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: 'cart_empty' };
  if (items.length > MAX_LINES) return { ok: false, error: 'cart_too_large' };
  const merged = new Map();
  for (const it of items) {
    const id = it && typeof it.id === 'string' ? it.id : '';
    const qty = it && it.qty;
    if (!byId.has(id)) return { ok: false, error: 'unknown_item' };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { ok: false, error: 'bad_quantity' };
    merged.set(id, Math.min(MAX_QTY, (merged.get(id) || 0) + qty));
  }
  const lines = [...merged].map(([id, qty]) => {
    const b = byId.get(id);
    const unit = toAgorot(b.price);
    return { id, title: b.title, qty, unit, sum: unit * qty };
  });
  const subtotal = lines.reduce((n, l) => n + l.sum, 0);
  const shipping = SHIPPING_ILS * 100;
  return { ok: true, lines, subtotal, shipping, total: subtotal + shipping };
}
