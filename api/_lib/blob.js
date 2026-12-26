// Shared low-level storage for the admin stores (orders/, messages/): private Vercel Blob via REST (fetch only)
// plus a local-file fallback for testing. See the header of orders-store.js for the Blob REST / auth details.
import { mkdir, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

const API = () => (process.env.VERCEL_BLOB_API_URL || 'https://vercel.com/api/blob').replace(/\/$/, '');
const API_VERSION = process.env.VERCEL_BLOB_API_VERSION || '13';
const TIMEOUT_MS = 8000;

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

const authHeaders = () => { const a = blobAuth(); if (!a) throw new Error('blob_no_credentials'); return a; };
const signal = () => AbortSignal.timeout(TIMEOUT_MS);

export async function blobList(prefix) {
  const out = [];
  let cursor;
  do {
    const u = `${API()}/?prefix=${encodeURIComponent(prefix)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const r = await fetch(u, { headers: { ...authHeaders(), 'x-api-version': API_VERSION }, signal: signal() });
    if (!r.ok) throw new Error(`blob_list_${r.status}`);
    const j = await r.json();
    out.push(...(j.blobs || []));
    cursor = j.hasMore ? j.cursor : undefined;
  } while (cursor);
  return out;
}

export async function blobRead(b) {
  // cache=0: same query param the official SDK uses (useCache:false) to bypass the CDN cache after overwrites.
  const sep = b.url.includes('?') ? '&' : '?';
  const r = await fetch(`${b.url}${sep}cache=0`, { headers: authHeaders(), signal: signal() });
  if (!r.ok) throw new Error(`blob_read_${r.status}`);
  return r.json();
}

export async function blobPut(pathname, record, overwrite) {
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

// ---- local file store (dir + pathname prefix are given by the caller) ----
export async function fileList(dir, prefix) {
  await mkdir(dir, { recursive: true });
  return (await readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => ({ pathname: prefix + f, file: join(dir, f) }));
}
export async function filePut(dir, prefix, pathname, record, overwrite) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, pathname.slice(prefix.length));
  if (!overwrite) { try { await readFile(file); throw new Error('exists'); } catch (e) { if (e.message === 'exists') throw e; } }
  await writeFile(file + '.tmp', JSON.stringify(record, null, 1));
  await rename(file + '.tmp', file);
}

/** All entries [{pathname, read()}] under `prefix`, from the local dir when ADMIN_LOCAL_STORE_DIR is set, else Blob. */
export async function entriesFor(dir, prefix) {
  if (localDir()) return (await fileList(dir, prefix)).map((e) => ({ pathname: e.pathname, read: async () => JSON.parse(await readFile(e.file, 'utf8')) }));
  return (await blobList(prefix)).map((b) => ({ pathname: b.pathname, read: () => blobRead(b) }));
}

/** Write one record (overwrite or create-only). */
export const putRecord = (dir, prefix, pathname, record, overwrite) =>
  (localDir() ? filePut(dir, prefix, pathname, record, overwrite) : blobPut(pathname, record, overwrite));

export async function pool(items, n, fn, tag = 'store') {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; console.log(`[${tag}] read failed: ${e?.message}`); } }
  }));
  return out;
}
