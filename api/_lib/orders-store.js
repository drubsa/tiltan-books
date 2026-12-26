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
import { mkdir, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

const API = () => (process.env.VERCEL_BLOB_API_URL || 'https://vercel.com/api/blob').replace(/\/$/, '');
const API_VERSION = process.env.VERCEL_BLOB_API_VERSION || '13';
const PREFIX = 'orders/';
const TIMEOUT_MS = 8000;

export const STATUSES = ['new', 'processing', 'shipped', 'cancelled'];
export const localDir = () => process.env.ADMIN_LOCAL_STORE_DIR || '';

// Per-request context so the OIDC header can be read without threading `req` through every call.
const als = new AsyncLocalStorage();
/** Call at the top of a handler: makes `req` visible to the store for the rest of that async flow. */
export function bindRequest(req) { try { als.enterWith(req || null); } catch { /* ignore */ } }
const oidcToken = () => {
  const h = als.getStore()?.headers?.['x-vercel-oidc-token'];
  return (Array.isArray(h) ? h[0] : h) || process.env.VERCEL_OIDC_TOKEN || '';
};
// -> { authorization, 'x-vercel-blob-store-id'? } or null
function blobAuth() {
  const rw = process.env.BLOB_READ_WRITE_TOKEN;
  if (rw) {
    const id = rw.split('_')[3];
    return { authorization: `Bearer ${rw}`, ...(id ? { 'x-vercel-blob-store-id': id } : {}) };
  }
  const oidc = oidcToken(), store = process.env.BLOB_STORE_ID;
  if (oidc && store) return { authorization: `Bearer ${oidc}`, 'x-vercel-blob-store-id': store };
  return null;
}
export const storageConfigured = () => Boolean(localDir() || process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && oidcToken()));

let warned = false;
export function warnOnce() {
  if (!warned) { warned = true; console.log('[orders-store] storage not configured (no BLOB_READ_WRITE_TOKEN or OIDC credentials): orders are not recorded'); }
}

export const pathnameFor = (o) => `${PREFIX}${String(o.createdAt).replace(/[^0-9A-Za-z]/g, '')}-${o.orderNumber}.json`;
const safeNum = (n) => /^[A-Za-z0-9_-]{3,40}$/.test(String(n));

const authHeaders = () => { const a = blobAuth(); if (!a) throw new Error('blob_no_credentials'); return a; };
const signal = () => AbortSignal.timeout(TIMEOUT_MS);

async function blobList() {
  const out = [];
  let cursor;
  do {
    const u = `${API()}/?prefix=${encodeURIComponent(PREFIX)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const r = await fetch(u, { headers: { ...authHeaders(), 'x-api-version': API_VERSION }, signal: signal() });
    if (!r.ok) throw new Error(`blob_list_${r.status}`);
    const j = await r.json();
    out.push(...(j.blobs || []));
    cursor = j.hasMore ? j.cursor : undefined;
  } while (cursor);
  return out;
}

async function blobRead(b) {
  // cache=0: same query param the official SDK uses (useCache:false) to bypass the CDN cache after overwrites.
  const sep = b.url.includes('?') ? '&' : '?';
  const r = await fetch(`${b.url}${sep}cache=0`, { headers: authHeaders(), signal: signal() });
  if (!r.ok) throw new Error(`blob_read_${r.status}`);
  return r.json();
}

async function blobPut(pathname, record, overwrite) {
  const r = await fetch(`${API()}/?pathname=${encodeURIComponent(pathname)}`, {
    method: 'PUT',
    headers: {
      ...authHeaders(),
      'x-api-version': API_VERSION,
      'x-vercel-blob-access': 'private',
      'x-add-random-suffix': '0',
      'x-allow-overwrite': overwrite ? '1' : '0',
      'x-content-type': 'application/json',
      'x-cache-control-max-age': '60',
    },
    body: JSON.stringify(record),
    signal: signal(),
  });
  if (!r.ok) throw new Error(`blob_put_${r.status}`);
}

// ---- local file store ----
async function fileList() {
  const dir = localDir();
  await mkdir(dir, { recursive: true });
  return (await readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => ({ pathname: PREFIX + f, file: join(dir, f) }));
}
async function filePut(pathname, record, overwrite) {
  const dir = localDir();
  await mkdir(dir, { recursive: true });
  const file = join(dir, pathname.slice(PREFIX.length));
  if (!overwrite) { try { await readFile(file); throw new Error('exists'); } catch (e) { if (e.message === 'exists') throw e; } }
  await writeFile(file + '.tmp', JSON.stringify(record, null, 1));
  await rename(file + '.tmp', file);
}

/** All entries [{pathname, read()}] */
async function entries() {
  if (localDir()) return (await fileList()).map((e) => ({ pathname: e.pathname, read: async () => JSON.parse(await readFile(e.file, 'utf8')) }));
  return (await blobList()).map((b) => ({ pathname: b.pathname, read: () => blobRead(b) }));
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; console.log(`[orders-store] read failed: ${e?.message}`); } }
  }));
  return out;
}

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
  const put = localDir() ? filePut : blobPut;
  await put(pathnameFor(order), order, false);
  return 'saved';
}

export async function updateOrder(orderNumber, patch) {
  if (!safeNum(orderNumber)) return null;
  const e = await findEntry(orderNumber);
  if (!e) return null;
  const cur = await e.read();
  const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  await (localDir() ? filePut : blobPut)(e.pathname, next, true);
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
