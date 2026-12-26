import { readJson, send } from './_lib/http.js';
import { bindRequest, recordContactSafe } from './_lib/messages-store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Single-line fields: strip control chars (incl. CR/LF) and collapse whitespace. Message keeps newlines.
const line = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim() : '');
const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '');
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

function validate(body) {
  const name = line(body.name), email = line(body.email), phone = line(body.phone), subject = line(body.subject), message = text(body.message);
  if (!name || name.length > 80) return { error: 'invalid_name' };
  if (!email || email.length > 120 || !EMAIL_RE.test(email)) return { error: 'invalid_email' };
  if (phone.length > 30) return { error: 'invalid_phone' };
  if (subject.length > 150) return { error: 'invalid_subject' };
  if (!message || message.length > 5000) return { error: 'invalid_message' };
  return { ok: true, name, email, phone, subject, message };
}

function html(c) {
  const row = (k, v) => `<p style="margin:4px 0"><strong>${k}:</strong> ${v}</p>`;
  return `<!doctype html><html lang="he" dir="rtl"><body dir="rtl" style="margin:0;background:#f6f0de;font-family:Arial,'Varela Round',sans-serif;color:#444;direction:rtl;text-align:right"><div dir="rtl" style="max-width:640px;margin:0 auto;padding:24px;background:#fffdf6">
<h1 style="color:#104249;font-size:22px;margin:0 0 12px">פנייה חדשה מהאתר</h1>
${row('שם', esc(c.name))}${row('דוא"ל', `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`)}${c.phone ? row('טלפון', esc(c.phone)) : ''}${c.subject ? row('נושא', esc(c.subject)) : ''}
<h2 style="color:#6b533f;font-size:17px;margin:16px 0 6px">ההודעה</h2>
<div style="background:#ede8d8;padding:12px 14px;border-radius:6px;line-height:1.6">${esc(c.message).replace(/\n/g, '<br>')}</div>
</div></body></html>`;
}

const plain = (c) => [
  'פנייה חדשה מהאתר', `שם: ${c.name}`, `דוא"ל: ${c.email}`,
  ...(c.phone ? [`טלפון: ${c.phone}`] : []), ...(c.subject ? [`נושא: ${c.subject}`] : []), '', c.message,
].join('\n');

export default async function handler(req, res) {
  bindRequest(req);
  const body = await readJson(req, res);
  if (!body) return;
  if (body.website) return send(res, 200, { ok: true }); // honeypot
  const v = validate(body);
  if (!v.ok) return send(res, 400, { ok: false, error: v.error });

  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log('[contact] not sent: resend_not_configured'); return send(res, 502, { ok: false, error: 'send_failed' }); }
  const from = process.env.ORDER_FROM_EMAIL || 'Tiltan Books <orders@tiltanbooks.com>';
  const notify = process.env.ORDER_NOTIFY_EMAIL || 'Tiltanbooks@gmail.com';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [notify], reply_to: v.email, subject: `פנייה חדשה מהאתר – ${v.name}`, html: html(v), text: plain(v) }),
    });
    if (!r.ok) throw new Error(`resend_${r.status}`);
  } catch (e) {
    console.log(`[contact] email error: ${e?.message}`);
    return send(res, 502, { ok: false, error: 'send_failed' });
  }
  // Inbox copy for /admin (never throws, ~4s cap, skipped silently when storage is not configured).
  await recordContactSafe(v);
  return send(res, 200, { ok: true });
}
