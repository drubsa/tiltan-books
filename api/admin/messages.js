import { readJson, send } from '../_lib/http.js';
import { guard } from '../_lib/admin-auth.js';
import { bindRequest, storageConfigured, listThreads, getThread, updateThread, createThread, msg, safeId, THREAD_STATUSES } from '../_lib/messages-store.js';
import { sendReply, FROM } from '../_lib/reply-email.js';

const MAX_BODY = 5000;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
// eslint-disable-next-line no-control-regex
const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
// eslint-disable-next-line no-control-regex
const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '');
const fromAddress = () => { const f = FROM(); return (f.match(/<([^>]+)>/) || [])[1] || f; };
const OUT_NAME = 'תלתן הוצאה לאור';

export default async function handler(req, res) {
  bindRequest(req);
  const mutating = req.method !== 'GET';
  if (!guard(req, res, { mutating })) return;
  if (!storageConfigured()) {
    if (req.method === 'GET') return send(res, 200, { configured: false, threads: [], unreadCount: 0 });
    return send(res, 503, { error: 'storage_not_configured' });
  }
  try {
    if (req.method === 'GET') {
      const threads = await listThreads();
      return send(res, 200, { configured: true, threads, unreadCount: threads.filter((t) => t.unread && t.status !== 'archived').length });
    }
    const body = await readJson(req, res, ['PATCH', 'POST'], 16 * 1024);
    if (!body) return;

    if (req.method === 'PATCH') {
      if (!safeId(body.threadId)) return send(res, 400, { error: 'invalid_thread' });
      if (body.unread !== undefined && typeof body.unread !== 'boolean') return send(res, 400, { error: 'invalid_unread' });
      if (body.status !== undefined && !THREAD_STATUSES.includes(body.status)) return send(res, 400, { error: 'invalid_status' });
      if (body.unread === undefined && body.status === undefined) return send(res, 400, { error: 'nothing_to_update' });
      const t = await updateThread(body.threadId, (cur) => {
        if (body.unread !== undefined) cur.unread = body.unread;
        if (body.status !== undefined) cur.status = body.status;
        return cur;
      });
      if (!t) return send(res, 404, { error: 'thread_not_found' });
      return send(res, 200, { ok: true, thread: t });
    }

    // POST
    const message = text(body.body);
    if (!message) return send(res, 400, { error: 'invalid_body' });
    if (message.length > MAX_BODY) return send(res, 400, { error: 'body_too_long' });

    if (body.action === 'reply') {
      if (!safeId(body.threadId)) return send(res, 400, { error: 'invalid_thread' });
      const t = await getThread(body.threadId);
      if (!t) return send(res, 404, { error: 'thread_not_found' });
      const subject = line(body.subject, 150) || `Re: ${t.subject || 'פנייתך אל תלתן הוצאה לאור'}`;
      let sent;
      try { sent = await sendReply({ to: t.customerEmail, name: t.customerName, subject, body: message }); }
      catch (e) { console.log(`[admin messages] reply email error: ${e?.message}`); return send(res, 502, { error: 'send_failed' }); }
      const out = msg('out', { senderName: OUT_NAME, senderEmail: fromAddress(), body: message, emailId: sent.emailId });
      const next = await updateThread(t.id, (cur) => { cur.messages.push(out); cur.unread = false; return cur; });
      return send(res, 200, { ok: true, thread: next });
    }

    if (body.action === 'new') {
      const customerName = line(body.customerName, 80), customerEmail = line(body.customerEmail, 120), subject = line(body.subject, 150);
      const orderId = line(body.orderId, 40);
      if (customerName.length < 2) return send(res, 400, { error: 'invalid_name' });
      if (!EMAIL_RE.test(customerEmail)) return send(res, 400, { error: 'invalid_email' });
      if (!subject) return send(res, 400, { error: 'invalid_subject' });
      let sent;
      try { sent = await sendReply({ to: customerEmail, name: customerName, subject, body: message }); }
      catch (e) { console.log(`[admin messages] new email error: ${e?.message}`); return send(res, 502, { error: 'send_failed' }); }
      const out = msg('out', { senderName: OUT_NAME, senderEmail: fromAddress(), body: message, emailId: sent.emailId });
      const t = await createThread({ customerName, customerEmail, subject, source: orderId ? 'order' : 'manual', orderId, unread: false, message: out });
      return send(res, 201, { ok: true, thread: t });
    }
    return send(res, 400, { error: 'invalid_action' });
  } catch (e) {
    console.log(`[admin messages] ${req.method} error: ${e?.message}`);
    return send(res, 502, { error: 'storage_error' });
  }
}
