// Order storage. Production: private Vercel Blob via its REST API (fetch only, no SDK).
// Local testing: JSON files in ADMIN_LOCAL_STORE_DIR. If neither is configured, storage is "not configured"
// and every write is skipped silently (the shop keeps working exactly as before).
//
// Blob REST details (adjust here if Vercel changes them):
//   API base  https://vercel.com/api/blob   (override: VERCEL_BLOB_API_URL)
//   put       PUT  {base}/?pathname=<path>  headers: authorization Bearer <token>, x-api-version,
//             x-vercel-blob-access: private, x-add-random-suffix: 0, x-allow-overwrite: 0|1, x-content-type
//   list      GET  {base}/?prefix=<p>&limit=<n>&cursor=<c>  -> { blobs:[{url,pathname,...}], cursor, hasMore }
//   read      GET  blob.url?cache=0 with authorization Bearer <token> (private blob URLs need the token;
//             cache=0 is what the official SDK sends for useCache:false, bypassing the CDN cache)
//
// Auth (first match wins):
//   1. BLOB_READ_WRITE_TOKEN  (+ x-vercel-blob-store-id parsed from the token: vercel_blob_rw_<storeId>_<secret>)
//   2. OIDC: Bearer <oidc token> + x-vercel-blob-store-id: BLOB_STORE_ID. The OIDC token is VERCEL_OIDC_TOKEN
//      (env) or, on Vercel functions, the per-request `x-vercel-oidc-token` header. The header is only visible
//      if the handler calls bindRequest(req) first (best effort: it is what @vercel/oidc reads on Vercel, but
//      I could not verify it against a live deployment; the env var path is the dependable one).
import { localDir, bindRequest, storageConfigured, entriesFor, putRecord, pool as poolBase } from './blob.js';

const PREFIX = 'orders/';
export { localDir, bindRequest, storageConfigured };
export const STATUSES = ['new', 'processing', 'shipped', 'cancelled'];

let warned = false;
export function warnOnce() {
  if (!warned) { warned = true; console.log('[orders-store] storage not configured (no BLOB_READ_WRITE_TOKEN or OIDC credentials): orders are not recorded'); }
}

export const pathnameFor = (o) => `${PREFIX}${String(o.createdAt).replace(/[^0-9A-Za-z]/g, '')}-${o.orderNumber}.json`;
const safeNum = (n) => /^[A-Za-z0-9_-]{3,40}$/.test(String(n));

const entries = () => entriesFor(localDir(), PREFIX);
const pool = (items, n, fn) => poolBase(items, n, fn, 'orders-store');

export async function listOrders() {
  const es = await entries();
  const all = (await pool(es, 8, (e) => e.read())).filter((o) => o && o.orderNumber);
  return all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function findEntry(orderNumber) {
  const es = await entries();
  return es.find((e) => e.pathname.endsWith(`-${orderNumber}.json`)) || null;
}
export async function getOrder(orderNumber) {
  if (!safeNum(orderNumber)) return null;
  const e = await findEntry(orderNumber);
  return e ? e.read() : null;
}

/** Writes a new order unless one with that number already exists. Returns 'saved' | 'exists'. */
export async function saveNewOrder(order) {
  if (!safeNum(order.orderNumber)) throw new Error('bad_order_number');
  if (await findEntry(order.orderNumber)) return 'exists';
  await putRecord(localDir(), PREFIX, pathnameFor(order), order, false);
  return 'saved';
}

export async function updateOrder(orderNumber, patch) {
  if (!safeNum(orderNumber)) return null;
  const e = await findEntry(orderNumber);
  if (!e) return null;
  const cur = await e.read();
  const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  await putRecord(localDir(), PREFIX, e.pathname, next, true);
  return next;
}

const num = (agorot) => Math.round(Number(agorot)) / 100;

/** Build a record from the checkout's cart (agorot) + customer. */
export function buildOrder({ orderNumber, source, method, paid, customer, lines, subtotal, shipping, total, paypalOrderId, captureId, adminNotes = '' }) {
  const now = new Date().toISOString();
  const rec = {
    orderNumber, createdAt: now, source,
    customer: { name: customer.name, email: customer.email, phone: customer.phone || '', address: customer.address, city: customer.city, zip: customer.zip || '', notes: customer.notes || '' },
    items: lines.map((l) => ({ id: l.id, title: l.title, qty: l.qty, unit: num(l.unit), sum: num(l.sum) })),
    subtotal: num(subtotal), shipping: num(shipping), total: num(total),
    paymentMethod: method, paymentStatus: paid ? 'paid' : 'pending',
    status: 'new', adminNotes, updatedAt: now,
  };
  if (paypalOrderId) rec.paypalOrderId = paypalOrderId;
  if (captureId) rec.captureId = captureId;
  return rec;
}

/** Never throws, never blocks longer than ~4s. Used by the public checkout handlers. */
export async function recordOrderSafe(input) {
  if (!storageConfigured()) { warnOnce(); return 'skipped'; }
  const work = (async () => {
    try { return await saveNewOrder(buildOrder(input)); }
    catch (e) { console.log(`[order ${input.orderNumber}] storage error: ${e?.message}`); return 'error'; }
  })();
  let timer;
  const timeout = new Promise((r) => { timer = setTimeout(() => { console.log(`[order ${input.orderNumber}] storage timeout`); r('timeout'); }, 4000); });
  try { return await Promise.race([work, timeout]); } finally { clearTimeout(timer); }
}
