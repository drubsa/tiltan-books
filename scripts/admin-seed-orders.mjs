// Writes ~8 SAMPLE orders (obviously fake data) into the local store dir. Local testing only.
// Usage: ADMIN_LOCAL_STORE_DIR=.admin-local/orders node scripts/admin-seed-orders.mjs
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = process.env.ADMIN_LOCAL_STORE_DIR;
if (!dir) { console.error('Set ADMIN_LOCAL_STORE_DIR (e.g. .admin-local/orders)'); process.exit(1); }
const books = JSON.parse(await readFile('src/data/books.json', 'utf8'));
await mkdir(dir, { recursive: true });

const people = [
  ['ישראל ישראלי', 'israel@example.com', '050-0000001', 'רחוב הדוגמה 1', 'תל אביב'],
  ['דנה לבנת', 'dana@example.com', '052-0000002', 'שדרות הבדיקה 22', 'חיפה'],
  ['יוסי כהן-בדיקה', 'yossi@example.com', '054-0000003', 'הרצל 5', 'ירושלים'],
  ['מיכל דמו', 'michal@example.com', '', 'דרך הניסוי 9', 'באר שבע'],
  ['אבי לדוגמה', 'avi@example.com', '053-0000005', 'הגפן 3', 'כפר סבא'],
  ['נועה בדויה', 'noa@example.com', '050-0000006', 'האלון 12', 'רעננה'],
  ['רון פיקטיבי', 'ron@example.com', '058-0000007', 'הזית 7', 'נתניה'],
  ['שרה דוגמית', 'sara@example.com', '050-0000008', 'התאנה 4', 'רחובות'],
];
const plan = [
  ['paypal', 'paid', 'new', 'paypal'], ['paypal', 'paid', 'processing', 'paypal'], ['bank_transfer', 'pending', 'new', 'manual'],
  ['other', 'pending', 'processing', 'manual'], ['paypal', 'paid', 'shipped', 'paypal'], ['bank_transfer', 'paid', 'shipped', 'manual'],
  ['paypal', 'paid', 'cancelled', 'paypal'], ['other', 'paid', 'new', 'admin'],
];
plan.forEach(([method, pay, status, source], i) => {
  const day = new Date(Date.now() - (plan.length - i) * 36 * 3600 * 1000);
  const createdAt = day.toISOString();
  const orderNumber = `TB-SAMPLE-${String(i + 1).padStart(2, '0')}`;
  const items = [0, 1].slice(0, 1 + (i % 2)).map((k) => { const b = books[(i * 3 + k * 5) % books.length]; const qty = 1 + ((i + k) % 3 === 0 ? 1 : 0); return { id: b.id, title: b.title, qty, unit: b.price, sum: b.price * qty }; });
  const subtotal = items.reduce((n, x) => n + x.sum, 0);
  const [name, email, phone, address, city] = people[i];
  const rec = {
    orderNumber, createdAt, source, customer: { name, email, phone, address, city, zip: '', notes: i === 0 ? 'דוגמה: נא לארוז במתנה' : '' },
    items, subtotal, shipping: 20, total: subtotal + 20, paymentMethod: method, paymentStatus: pay, status, adminNotes: i === 4 ? 'נשלח בדואר רשום (דוגמה)' : '', updatedAt: createdAt,
  };
  if (method === 'paypal') { rec.paypalOrderId = `SAMPLEPP${i}`; rec.captureId = `SAMPLECAP${i}`; }
  return writeFile(join(dir, `${createdAt.replace(/[^0-9A-Za-z]/g, '')}-${orderNumber}.json`), JSON.stringify(rec, null, 1));
});
console.log(`wrote ${plan.length} sample orders to ${dir}`);
