// Outgoing admin replies via the Resend REST API. Throws on failure (callers must not store the message then).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const FROM = () => process.env.ORDER_FROM_EMAIL || 'Tiltan Books <orders@tiltanbooks.com>';
export const REPLY_TO = () => process.env.ORDER_NOTIFY_EMAIL || 'Tiltanbooks@gmail.com';

const html = (name, body) => `<!doctype html><html lang="he" dir="rtl"><body dir="rtl" style="margin:0;background:#f6f0de;font-family:Arial,'Varela Round',sans-serif;color:#444;direction:rtl;text-align:right"><div dir="rtl" style="max-width:640px;margin:0 auto;padding:24px;background:#fffdf6">
${name ? `<p style="margin:0 0 12px;color:#6b533f">שלום ${esc(name)},</p>` : ''}
<div style="line-height:1.7;font-size:16px">${esc(body).replace(/\n/g, '<br>')}</div>
<p style="margin:24px 0 0;padding-top:12px;border-top:1px solid #dbd3bf;color:#104249">בברכה,<br><strong>תלתן הוצאה לאור</strong></p>
</div></body></html>`;

/** -> { emailId } */
export async function sendReply({ to, name, subject, body }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.ADMIN_LOCAL_STORE_DIR) { console.log(`[reply] local dev: e-mail NOT sent (simulated) to ${to}`); return { emailId: `local-${Date.now()}` }; }
    throw new Error('resend_not_configured');
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM(), to: [to], reply_to: REPLY_TO(), subject, html: html(name, body), text: `${name ? `שלום ${name},\n\n` : ''}${body}\n\nבברכה,\nתלתן הוצאה לאור` }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`resend_${r.status}`);
  let id; try { id = (await r.json()).id; } catch { /* ignore */ }
  return { emailId: id || '' };
}
