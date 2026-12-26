// Message threads (admin inbox). One private JSON blob per thread: messages/<threadId>.json.
// Storage layer is shared with orders (see blob.js). Local testing: files in <ADMIN_LOCAL_STORE_DIR>/../messages
// (override with ADMIN_LOCAL_MESSAGES_DIR).
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { localDir, bindRequest, storageConfigured, entriesFor, putRecord, pool as poolBase } from './blob.js';

export { localDir, bindRequest, storageConfigured };

const PREFIX = 'messages/';
export const THREAD_STATUSES = ['open', 'resolved', 'archived'];
export const messagesDir = () => process.env.ADMIN_LOCAL_MESSAGES_DIR || (localDir() ? resolve(localDir(), '..', 'messages') : '');

export const safeId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(id);
const newId = () => `${new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14)}-${randomBytes(6).toString('hex')}`;
const pathFor = (id) => `${PREFIX}${id}.json`;
const entries = () => entriesFor(messagesDir(), PREFIX);
const put = (id, rec, overwrite) => putRecord(messagesDir(), PREFIX, pathFor(id), rec, overwrite);

export async function listThreads() {
  const all = (await poolBase(await entries(), 8, (e) => e.read(), 'messages-store')).filter((t) => t && t.id);
  return all.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function getThread(id) {
  if (!safeId(id)) return null;
  const e = (await entries()).find((x) => x.pathname === pathFor(id));
  return e ? e.read() : null;
}

export async function saveThread(t) {
  if (!safeId(t.id)) throw new Error('bad_thread_id');
  await put(t.id, t, true);
  return t;
}

export async function updateThread(id, fn) {
  const cur = await getThread(id);
  if (!cur) return null;
  const next = fn(cur) || cur;
  next.updatedAt = new Date().toISOString();
  return saveThread(next);
}

export function msg(direction, { senderName, senderEmail, body, emailId }) {
  return { id: randomBytes(5).toString('hex'), direction, senderName, senderEmail, body, sentAt: new Date().toISOString(), ...(emailId ? { emailId } : {}) };
}

export async function createThread({ customerName, customerEmail, subject, source, orderId, status = 'open', unread, message, customerPhone }) {
  const now = new Date().toISOString();
  const t = {
    id: newId(), customerName, customerEmail, ...(customerPhone ? { customerPhone } : {}), subject, source,
    ...(orderId ? { orderId } : {}), status, unread: Boolean(unread), createdAt: now, updatedAt: now, messages: [message],
  };
  await put(t.id, t, false);
  return t;
}

/** Contact-form submission -> append to the customer's open thread (same e-mail, case-insensitive) or start a new one. */
export async function addIncoming(c) {
  const email = c.email.toLowerCase();
  const message = msg('in', { senderName: c.name, senderEmail: c.email, body: c.message });
  const match = (await listThreads()).find((t) => t.status === 'open' && String(t.customerEmail).toLowerCase() === email);
  if (match) {
    return updateThread(match.id, (t) => {
      t.messages.push(message); t.unread = true; t.status = 'open';
      if (c.phone && !t.customerPhone) t.customerPhone = c.phone;
      return t;
    });
  }
  return createThread({ customerName: c.name, customerEmail: c.email, customerPhone: c.phone, subject: c.subject || 'פנייה מהאתר', source: 'contact', unread: true, message });
}

/** Never throws, never blocks longer than ~4s. Used by the public contact handler. */
export async function recordContactSafe(c) {
  if (!storageConfigured()) return 'skipped';
  let timer;
  const work = addIncoming(c).then(() => 'saved', (e) => { console.log(`[messages] storage error: ${e?.message}`); return 'error'; });
  const timeout = new Promise((r) => { timer = setTimeout(() => { console.log('[messages] storage timeout'); r('timeout'); }, 4000); });
  try { return await Promise.race([work, timeout]); } finally { clearTimeout(timer); }
}
