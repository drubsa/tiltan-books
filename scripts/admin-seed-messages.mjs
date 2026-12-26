// Writes 6 SAMPLE message threads (obviously fake data, example.com addresses) for local testing only.
// Usage: ADMIN_LOCAL_STORE_DIR=.admin-local/orders node scripts/admin-seed-messages.mjs
// (threads go to <ADMIN_LOCAL_STORE_DIR>/../messages, or ADMIN_LOCAL_MESSAGES_DIR)
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const base = process.env.ADMIN_LOCAL_STORE_DIR || '.admin-local/orders';
const dir = process.env.ADMIN_LOCAL_MESSAGES_DIR || resolve(base, '..', 'messages');
await mkdir(dir, { recursive: true });

const OUT = { senderName: 'תלתן הוצאה לאור', senderEmail: 'orders@example.com' };
const ago = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const m = (direction, who, email, body, hoursAgo, i) => ({ id: `m${i}`, direction, senderName: direction === 'out' ? OUT.senderName : who, senderEmail: direction === 'out' ? OUT.senderEmail : email, body, sentAt: ago(hoursAgo), ...(direction === 'out' ? { emailId: `sample-email-${i}` } : {}) });

const plan = [
  { name: 'ישראל ישראלי', email: 'israel@example.com', subject: 'שאלה על משלוח לחו״ל', source: 'contact', status: 'open', unread: true, phone: '050-0000001',
    msgs: [['in', 'שלום, האם אפשר לשלוח ספרים לגרמניה? ומה העלות בערך?', 3]] },
  { name: 'דנה לבנת', email: 'dana@example.com', subject: 'בנוגע להזמנה TB-SAMPLE-02', source: 'order', orderId: 'TB-SAMPLE-02', status: 'open', unread: false,
    msgs: [['out', 'שלום דנה, ההזמנה שלך בטיפול ותצא אליך מחר.', 30], ['in', 'תודה רבה! אשמח לקבל מספר מעקב.', 26], ['out', 'בשמחה, נשלח מספר מעקב ברגע שהחבילה תצא.', 25]] },
  { name: 'יוסי כהן-בדיקה', email: 'yossi@example.com', subject: 'האם הספר קיים במלאי?', source: 'contact', status: 'resolved', unread: false,
    msgs: [['in', 'שלום, רציתי לדעת אם הספר "דוגמה" קיים במלאי.\nתודה מראש!', 120], ['out', 'שלום יוסי, כן, הספר במלאי ואפשר להזמין דרך האתר.', 118]] },
  { name: 'מיכל דמו', email: 'michal@example.com', subject: 'הצעה לשיתוף פעולה', source: 'contact', status: 'archived', unread: false,
    msgs: [['in', 'שלום, אני מורה ורוצה לשאול על הנחה לרכישה קבוצתית לבית הספר.', 400], ['out', 'שלום מיכל, נשמח לדבר. אפשר לחזור אלינו בטלפון.', 396]] },
  { name: 'אבי לדוגמה', email: 'avi@example.com', subject: 'פנייה ללא נושא', source: 'manual', status: 'open', unread: true,
    msgs: [['out', 'שלום אבי, מצורפת תשובה לפנייתך בטלפון.', 50], ['in', 'תודה, קיבלתי. יש לי עוד שאלה לגבי אופן התשלום: האם אפשר בהעברה בנקאית?', 5], ['in', 'וגם: האם יש אפשרות לאיסוף עצמי?', 4.5]] },
  { name: 'נועה בדויה', email: 'noa@example.com', subject: 'הכריכה הגיעה פגומה', source: 'contact', status: 'open', unread: true,
    msgs: [['in', 'שלום, קיבלתי את החבילה והכריכה של אחד הספרים נקרעה במשלוח. מה עושים?\nמצורפות תמונות (דוגמה בלבד).', 1]] },
];

let i = 0;
for (const [idx, p] of plan.entries()) {
  const msgs = p.msgs.map(([d, body, h]) => m(d, p.name, p.email, body, h, ++i));
  const id = `${new Date(msgs[0].sentAt).toISOString().replace(/[^0-9]/g, '').slice(0, 14)}-sample${String(idx + 1).padStart(2, '0')}`;
  const t = { id, customerName: p.name, customerEmail: p.email, ...(p.phone ? { customerPhone: p.phone } : {}), subject: p.subject, source: p.source, ...(p.orderId ? { orderId: p.orderId } : {}),
    status: p.status, unread: p.unread, createdAt: msgs[0].sentAt, updatedAt: msgs[msgs.length - 1].sentAt, messages: msgs };
  await writeFile(join(dir, `${id}.json`), JSON.stringify(t, null, 1));
}
console.log(`wrote ${plan.length} sample threads to ${dir}`);
