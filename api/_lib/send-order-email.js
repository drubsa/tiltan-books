// Order e-mails via the Resend REST API (no SDK). Never throws: an e-mail problem must not fail an order.
import { fmtIls } from './catalog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const METHOD_LABEL = { paypal: 'PayPal / כרטיס אשראי', bank_transfer: 'העברה בנקאית', other: 'דרכי תשלום אחרות' };

const wrap = (inner) => `<!doctype html><html lang="he" dir="rtl"><body dir="rtl" style="margin:0;background:#f6f0de;font-family:Arial,'Varela Round',sans-serif;color:#444;direction:rtl;text-align:right"><div dir="rtl" style="max-width:640px;margin:0 auto;padding:24px;background:#fffdf6">${inner}</div></body></html>`;

function table(order) {
  const rows = order.lines.map((l) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #dbd3bf">${esc(l.title)}</td><td style="padding:6px 8px;border-bottom:1px solid #dbd3bf;text-align:center">${l.qty}</td><td style="padding:6px 8px;border-bottom:1px solid #dbd3bf">${fmtIls(l.unit)} ₪</td><td style="padding:6px 8px;border-bottom:1px solid #dbd3bf">${fmtIls(l.sum)} ₪</td></tr>`).join('');
  return `<table dir="rtl" style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr style="background:#ede8d8"><th style="padding:6px 8px;text-align:right">ספר</th><th style="padding:6px 8px">כמות</th><th style="padding:6px 8px;text-align:right">מחיר</th><th style="padding:6px 8px;text-align:right">סכום</th></tr></thead><tbody>${rows}</tbody></table>
<p style="margin:12px 0 0">סכום ביניים: ${fmtIls(order.subtotal)} ₪<br>משלוח לישראל: ${fmtIls(order.shipping)} ₪<br><strong style="color:#784622;font-size:17px">סה"כ: ${fmtIls(order.total)} ₪</strong></p>`;
}

function shopEmail(o) {
  const c = o.customer;
  const status = o.paid ? `שולם${o.captureId ? ` (PayPal: ${esc(o.captureId)})` : ''}` : 'ממתין לתשלום';
  return wrap(`<h1 style="color:#104249;font-size:22px;margin:0 0 12px">הזמנה חדשה ${esc(o.orderNumber)}</h1>
<p><strong>אמצעי תשלום:</strong> ${esc(METHOD_LABEL[o.method] || o.method)}<br><strong>סטטוס:</strong> ${status}</p>
<h2 style="color:#6b533f;font-size:17px">פרטי הלקוח</h2>
<p>${esc(c.name)}<br>דוא"ל: <a href="mailto:${esc(c.email)}">${esc(c.email)}</a><br>טלפון: ${esc(c.phone) || '—'}<br>כתובת: ${esc(c.address)}, ${esc(c.city)}${c.zip ? ' ' + esc(c.zip) : ''}<br>הערות: ${esc(c.notes).replace(/\n/g, '<br>') || '—'}</p>
<h2 style="color:#6b533f;font-size:17px">פריטים</h2>${table(o)}`);
}

function buyerEmail(o) {
  const next = o.method === 'paypal' ? 'התשלום התקבל, והספרים ייצאו אליכם בקרוב.'
    : o.method === 'bank_transfer' ? 'פרטי ההעברה הבנקאית וחשבונית מס יישלחו אליכם בדוא"ל נפרד.'
    : 'תלתן הוצאה לאור תיצור איתכם קשר תוך 24 שעות לתיאום התשלום.';
  return wrap(`<h1 style="color:#104249;font-size:22px;margin:0 0 12px">תודה על הזמנתכם, ${esc(o.customer.name)}!</h1>
<p>קיבלנו את הזמנתכם. מספר ההזמנה: <strong>${esc(o.orderNumber)}</strong></p><p>${next}</p>
${table(o)}
<p style="margin-top:16px">כתובת למשלוח: ${esc(o.customer.address)}, ${esc(o.customer.city)}</p>
<p style="color:#6b533f">בברכה,<br>תלתן הוצאה לאור</p>`);
}

async function post(key, payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`resend_${r.status}`);
}

/** order: { orderNumber, method, paid, captureId?, customer, lines, subtotal, shipping, total } */
export async function sendOrderEmails(order) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[order ${order.orderNumber}] email not sent: resend_not_configured`);
    return { sent: false, reason: 'resend_not_configured' };
  }
  const notify = process.env.ORDER_NOTIFY_EMAIL || 'Tiltanbooks@gmail.com';
  const from = process.env.ORDER_FROM_EMAIL || 'תלתן הוצאה לאור <onboarding@resend.dev>';
  const results = await Promise.allSettled([
    post(key, { from, to: [notify], reply_to: order.customer.email, subject: `הזמנה חדשה ${order.orderNumber} – ${fmtIls(order.total)} ₪`, html: shopEmail(order) }),
    post(key, { from, to: [order.customer.email], reply_to: notify, subject: `אישור הזמנה ${order.orderNumber} – תלתן הוצאה לאור`, html: buyerEmail(order) }),
  ]);
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length) console.log(`[order ${order.orderNumber}] email failures: ${failed.map((f) => f.reason?.message).join(',')}`);
  return { sent: failed.length < results.length, shop: results[0].status === 'fulfilled', buyer: results[1].status === 'fulfilled' };
}

export const newOrderNumber = () => {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `TB-${ymd}-${s}`;
};
