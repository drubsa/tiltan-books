/* Tiltan back office – vanilla JS. All dynamic text is inserted with textContent (never innerHTML). */
(() => {
  'use strict';
  const CFG = JSON.parse(document.getElementById('cfg').textContent);
  const $ = (id) => document.getElementById(id);
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) el.append(k);
    return el;
  };
  const ERR = {
    unauthorized: 'ההתחברות פגה, יש להתחבר מחדש.', wrong_password: 'סיסמה שגויה.', too_many_attempts: 'יותר מדי ניסיונות. נסו שוב בעוד כרבע שעה.',
    admin_not_configured: 'מערכת הניהול עדיין לא הוגדרה (חסר ADMIN_PASSWORD).', bad_origin: 'הבקשה נדחתה (מקור לא תקין).',
    invalid_title: 'שם הספר חסר או ארוך מדי.', invalid_price: 'מחיר לא תקין (0–10000).', invalid_pages: 'מספר עמודים לא תקין.', invalid_ga: 'שדה GA ארוך מדי.',
    invalid_category: 'קטגוריה לא תקינה.', invalid_description: 'התיאור ארוך מדי.', invalid_slug: 'כתובת באנגלית לא תקינה.', slug_taken: 'כתובת זו כבר קיימת.',
    cover_required: 'חובה להעלות תמונת כריכה.', image_too_large: 'התמונה גדולה מדי (עד 3MB).', image_too_large_or_invalid: 'התמונה גדולה מדי או לא תקינה.',
    unsupported_image_type: 'סוג קובץ לא נתמך (JPG / PNG / WebP בלבד).', invalid_image: 'קובץ תמונה לא תקין.', book_not_found: 'הספר לא נמצא.',
    github_not_configured: 'עריכת ספרים לא הוגדרה בשרת (חסר GITHUB_ADMIN_TOKEN).', github_error: 'שגיאה בשמירה ל-GitHub. נסו שוב.',
    payload_too_large: 'הבקשה גדולה מדי.', storage_error: 'שגיאה בגישה לאחסון ההזמנות.', storage_not_configured: 'אחסון ההזמנות לא הוגדר.', order_not_found: 'ההזמנה לא נמצאה.',
    invalid_body: 'יש לכתוב הודעה.', body_too_long: 'ההודעה ארוכה מדי (עד 5000 תווים).', invalid_name: 'יש להזין שם.', invalid_email: 'כתובת דוא״ל לא תקינה.', invalid_subject: 'יש להזין נושא.',
    invalid_thread: 'השיחה לא תקינה.', thread_not_found: 'השיחה לא נמצאה.', send_failed: 'שליחת המייל נכשלה, ההודעה לא נשלחה. נסו שוב.',
  };
  const errText = (e) => ERR[e] || 'אירעה שגיאה. נסו שוב.';

  async function api(path, method = 'GET', body) {
    const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await r.json(); } catch { /* empty */ }
    if (r.status === 401 && path !== '/api/admin/login/') showLogin();
    if (!r.ok) { const e = new Error(data.error || 'error'); e.code = data.error; e.field = data.field; e.status = r.status; throw e; }
    return data;
  }

  // ---------- auth ----------
  function showLogin() { $('app').hidden = true; $('logout').hidden = true; $('login').hidden = false; $('pw').focus(); }
  function showApp() { $('login').hidden = true; $('app').hidden = false; $('logout').hidden = false; loadBooks(); loadOrders(); loadMessages(); }
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('loginMsg'); msg.hidden = true;
    try { await api('/api/admin/login/', 'POST', { password: $('pw').value }); $('pw').value = ''; showApp(); }
    catch (err) { msg.textContent = errText(err.code); msg.hidden = false; }
  });
  $('logout').addEventListener('click', async () => { try { await api('/api/admin/logout/', 'POST', {}); } catch { /* ignore */ } showLogin(); });
  api('/api/admin/me/').then(showApp, (e) => { if (e.code === 'admin_not_configured') { $('loginMsg').textContent = errText(e.code); $('loginMsg').hidden = false; } showLogin(); });

  // ---------- tabs ----------
  function tab(name) {
    for (const t of ['books', 'orders', 'messages']) { $('tab-' + t).setAttribute('aria-selected', String(t === name)); $('panel-' + t).hidden = t !== name; }
  }
  $('tab-books').addEventListener('click', () => tab('books'));
  $('tab-orders').addEventListener('click', () => tab('orders'));
  $('tab-messages').addEventListener('click', () => { tab('messages'); loadMessages(); });

  // ---------- books ----------
  let BOOKS = [], CATS = CFG.categories, GH = false;
  const localThumbs = {};
  const thumbOf = (b) => localThumbs[b.id] || CFG.thumbs[b.cover];
  const nf = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
  const shekel = (n) => nf.format(n) + ' ₪';
  const catSel = $('bookCat');
  const fCat = $('f_cat');
  for (const c of CATS) { catSel.append(h('option', { value: c, text: c })); fCat.append(h('option', { value: c, text: c })); }

  async function loadBooks() {
    try {
      const d = await api('/api/admin/books/');
      BOOKS = d.books; GH = d.githubConfigured;
      if (d.categories && d.categories.length) CATS = d.categories;
      const b = $('booksBanner');
      b.hidden = GH;
      if (!GH) b.textContent = 'מוצג המידע שנפרס עם האתר. עריכת ספרים תהיה זמינה לאחר הגדרת GITHUB_ADMIN_TOKEN בשרת.';
      renderBooks();
    } catch (e) { $('bookCount').textContent = errText(e.code); }
  }
  function renderBooks() {
    const q = $('bookSearch').value.trim().toLowerCase(), c = catSel.value;
    const list = BOOKS.filter((b) => (!c || b.category === c) && (!q || (b.title + ' ' + (b.ga || '')).toLowerCase().includes(q)));
    $('bookCount').textContent = `${list.length} ספרים`;
    const ul = $('bookList'); ul.replaceChildren();
    for (const b of list) {
      const src = thumbOf(b);
      ul.append(h('li', {}, h('button', { class: 'book', type: 'button', onclick: () => openForm(b) },
        src ? h('img', { src, alt: '', loading: 'lazy', width: 48, height: 64 }) : h('span', { class: 'thumb0' }),
        h('span', {}, h('span', { class: 'book__t', text: b.title }), h('br'), h('span', { class: 'book__m', text: `${b.category}${b.pages ? ` · ${b.pages} עמ׳` : ''}${b.ga ? ` · ${b.ga}` : ''}` })),
        h('span', { class: 'book__p', text: shekel(b.price) }))));
    }
  }
  $('bookSearch').addEventListener('input', renderBooks);
  catSel.addEventListener('change', renderBooks);

  // drawer
  let editing = null, pendingCover = null, lastFocus = null;
  const msg = $('formMsg');
  const setMsg = (text, ok) => { msg.textContent = text || ''; msg.hidden = !text; msg.className = 'msg ' + (ok ? 'msg--ok' : 'msg--err'); };
  function openForm(b) {
    editing = b || null; pendingCover = null; lastFocus = document.activeElement; setMsg('');
    $('drawerTitle').textContent = b ? 'עריכת ספר' : 'ספר חדש';
    $('f_title').value = b ? b.title : '';
    $('f_price').value = b ? b.price : '';
    $('f_pages').value = b && b.pages != null ? b.pages : '';
    $('f_ga').value = b && b.ga ? b.ga : '';
    fCat.value = b ? b.category : CATS[0];
    $('f_desc').value = b ? b.description || '' : '';
    $('f_slug').value = '';
    $('slugField').hidden = Boolean(b);
    $('f_cover').value = ''; $('coverName').textContent = 'לא נבחר קובץ';
    $('coverReq').textContent = b ? '(להחלפה בלבד)' : '(חובה)';
    const src = b ? thumbOf(b) : '';
    $('coverPrev').src = src || 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    $('saveBook').disabled = !GH;
    if (!GH) setMsg('שמירה לא זמינה: GITHUB_ADMIN_TOKEN לא הוגדר בשרת.');
    $('scrim').hidden = false; $('drawer').hidden = false; $('f_title').focus();
  }
  function closeForm() { $('drawer').hidden = true; $('scrim').hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  $('newBook').addEventListener('click', () => openForm(null));
  $('drawerClose').addEventListener('click', closeForm);
  $('scrim').addEventListener('click', closeForm);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('drawer').hidden) closeForm(); });

  // Read an image; re-encode large photos to JPEG so the upload stays under the 3MB / 4.5MB limits.
  function readCover(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('unsupported_image_type'));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('invalid_image'));
      fr.onload = () => {
        const url = fr.result;
        if (file.size <= 2.5 * 1024 * 1024) return resolve(url);
        const img = new Image();
        img.onerror = () => reject(new Error('invalid_image'));
        img.onload = () => {
          const k = Math.min(1, 1800 / Math.max(img.width, img.height));
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/jpeg', 0.88));
        };
        img.src = url;
      };
      fr.readAsDataURL(file);
    });
  }
  $('f_cover').addEventListener('change', async () => {
    const f = $('f_cover').files[0]; pendingCover = null;
    $('coverName').textContent = f ? f.name : 'לא נבחר קובץ';
    if (!f) return;
    try { pendingCover = await readCover(f); $('coverPrev').src = pendingCover; setMsg(''); }
    catch (e) { $('f_cover').value = ''; $('coverName').textContent = 'לא נבחר קובץ'; setMsg(errText(e.message)); }
  });

  $('bookForm').addEventListener('submit', async (e) => {
    e.preventDefault(); setMsg('');
    const body = {
      title: $('f_title').value.trim(), price: $('f_price').value, category: fCat.value,
      pages: $('f_pages').value === '' ? null : Number($('f_pages').value), ga: $('f_ga').value.trim() || null, description: $('f_desc').value,
    };
    if (!body.title) return setMsg(errText('invalid_title'));
    if (body.price === '' || isNaN(Number(body.price))) return setMsg(errText('invalid_price'));
    body.price = Number(body.price);
    if (pendingCover) body.cover = { data: pendingCover };
    if (!editing && !pendingCover) return setMsg(errText('cover_required'));
    if (!editing && $('f_slug').value.trim()) body.slug = $('f_slug').value.trim();
    if (editing) body.id = editing.id;
    const btn = $('saveBook'); btn.disabled = true; btn.textContent = 'שומר…';
    try {
      const d = await api('/api/admin/books/', editing ? 'PUT' : 'POST', body);
      if (editing) Object.assign(editing, { title: body.title, price: body.price, category: body.category, pages: body.pages, ga: body.ga, description: body.description });
      else {
        const nb = { id: d.id, slug: d.slug, title: body.title, price: body.price, category: body.category, pages: body.pages, ga: body.ga, description: body.description, cover: '' };
        if (pendingCover) localThumbs[d.id] = pendingCover;
        BOOKS.push(nb); editing = nb;
      }
      if (editing && pendingCover) localThumbs[editing.id] = pendingCover;
      renderBooks(); setMsg(d.notice || 'נשמר. השינויים יעלו לאתר תוך כדקה.', true);
    } catch (err) { setMsg(errText(err.code)); }
    finally { btn.disabled = !GH; btn.textContent = 'שמירה'; }
  });

  // ---------- orders ----------
  const STATUS = { new: 'חדש', processing: 'בטיפול', shipped: 'נשלח', cancelled: 'בוטל' };
  const METHOD = { paypal: 'PayPal / אשראי', bank_transfer: 'העברה בנקאית', other: 'bit / אחר' };
  const PAYST = { paid: 'שולם', pending: 'ממתין לתשלום' };
  const SOURCE = { paypal: 'אתר (PayPal)', manual: 'אתר (הזמנה ידנית)', admin: 'הוזמן בטלפון / ניהול' };
  let ORDERS = [], statusFilter = '', open = new Set();
  const dtf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  // DD.MM.YYYY HH:MM (Israel time); shown inside dir=ltr so it doesn't scramble in the RTL page
  const fmtDate = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const p = {}; dtf.formatToParts(d).forEach((x) => { p[x.type] = x.value; }); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; };
  const itemsSummary = (o) => (o.items || []).map((i) => `${i.title}${i.qty > 1 ? ` ×${i.qty}` : ''}`).join(', ');

  async function loadOrders() {
    try {
      const d = await api('/api/admin/orders/');
      const b = $('ordersBanner');
      if (!d.configured) { b.hidden = false; b.textContent = 'אחסון ההזמנות עדיין לא הוגדר. כדי לראות הזמנות כאן יש לחבר Vercel Blob פרטי לפרויקט (ראו ADMIN_SETUP.md). בינתיים ההזמנות ממשיכות להגיע במייל כרגיל.'; $('ordersBody').hidden = true; return; }
      b.hidden = true; $('ordersBody').hidden = false;
      ORDERS = d.orders; renderOrders();
    } catch (e) { $('ordersBanner').hidden = false; $('ordersBanner').textContent = errText(e.code); }
  }

  const pills = $('statusPills');
  for (const [k, label] of [['', 'הכל'], ['new', 'חדש'], ['processing', 'בטיפול'], ['shipped', 'נשלח'], ['cancelled', 'בוטל']]) {
    pills.append(h('button', { class: 'pill', type: 'button', 'data-s': k, 'aria-pressed': String(k === ''), text: label, onclick: () => { statusFilter = k; renderOrders(); } }));
  }
  $('orderSearch').addEventListener('input', renderOrders);

  const filtered = () => {
    const q = $('orderSearch').value.trim().toLowerCase();
    return ORDERS.filter((o) => (!statusFilter || o.status === statusFilter)
      && (!q || [o.orderNumber, o.customer?.name, o.customer?.email, o.customer?.phone].join(' ').toLowerCase().includes(q)));
  };

  function counters() {
    const c = { new: 0, processing: 0, shipped: 0 };
    for (const o of ORDERS) if (c[o.status] !== undefined) c[o.status]++;
    const box = $('counters'); box.replaceChildren();
    for (const [n, l] of [[c.new, 'חדשות'], [c.processing, 'בטיפול'], [c.shipped, 'נשלחו'], [ORDERS.length, 'סה״כ']]) box.append(h('div', { class: 'counter' }, h('b', { text: String(n) }), h('span', { text: l })));
  }

  function statusSelect(o) {
    const sel = h('select', { 'aria-label': 'סטטוס הזמנה', onclick: (e) => e.stopPropagation(), onchange: async () => {
      const prev = o.status; sel.disabled = true;
      try { const d = await api('/api/admin/orders/', 'PATCH', { orderNumber: o.orderNumber, status: sel.value }); Object.assign(o, d.order); renderOrders(); }
      catch (e) { sel.value = prev; alert(errText(e.code)); sel.disabled = false; }
    } }, Object.entries(STATUS).map(([k, v]) => h('option', { value: k, text: v })));
    sel.value = o.status; return sel;
  }

  function detailRow(o) {
    const c = o.customer || {};
    const notes = h('textarea', { rows: 3, maxlength: 2000, 'aria-label': 'הערות פנימיות' }); notes.value = o.adminNotes || '';
    const note = h('span', { class: 'muted' });
    const save = h('button', { class: 'btn', type: 'button', text: 'שמירת הערות', onclick: async () => {
      save.disabled = true; note.textContent = '';
      try { const d = await api('/api/admin/orders/', 'PATCH', { orderNumber: o.orderNumber, adminNotes: notes.value }); o.adminNotes = d.order.adminNotes; note.textContent = 'נשמר ✓'; }
      catch (e) { note.textContent = errText(e.code); } finally { save.disabled = false; }
    } });
    const lines = h('table', {}, (o.items || []).map((i) => h('tr', {}, h('td', { text: i.title }), h('td', { text: `×${i.qty}` }), h('td', { text: shekel(i.unit) }), h('td', { text: shekel(i.sum) }))),
      h('tr', {}, h('td', { colspan: 3, text: 'משלוח' }), h('td', { text: shekel(o.shipping || 0) })),
      h('tr', {}, h('td', { colspan: 3, text: 'סה״כ' }), h('td', { class: 'tot', text: shekel(o.total) })));
    const ref = [o.paypalOrderId && `PayPal order: ${o.paypalOrderId}`, o.captureId && `capture: ${o.captureId}`].filter(Boolean);
    return h('tr', { class: 'd' }, h('td', { colspan: 8 }, h('div', { class: 'detail' },
      h('div', {}, h('h3', { text: 'פריטים' }), lines),
      h('div', {}, h('h3', { text: 'לקוח' }),
        h('p', { text: c.name || '' }),
        h('p', { class: 'ltr' }, h('a', { href: 'mailto:' + encodeURIComponent(c.email || ''), text: c.email || '' })),
        h('p', { class: 'ltr' }, c.phone ? h('a', { href: 'tel:' + String(c.phone).replace(/[^0-9+]/g, ''), text: c.phone }) : ''),
        h('p', { text: [c.address, c.city, c.zip].filter(Boolean).join(', ') }),
        c.notes ? h('p', { text: 'הערות הלקוח: ' + c.notes }) : null,
        h('p', { class: 'muted', text: `מקור: ${SOURCE[o.source] || o.source || ''}` }),
        ref.length ? h('p', { class: 'muted ltr', text: ref.join(' · ') }) : null),
      h('div', {}, h('h3', { text: 'הערות פנימיות' }), notes, save, ' ', note,
        h('p', {}, h('button', { class: 'btn btn--ghost', type: 'button', text: 'שלח הודעה ללקוח', onclick: () => {
          tab('messages'); loadMessages();
          openNewMsg({ name: c.name || '', email: c.email || '', subject: `בנוגע להזמנה ${o.orderNumber}`, orderId: o.orderNumber });
        } }))))));
  }

  function renderOrders() {
    counters();
    for (const b of pills.children) b.setAttribute('aria-pressed', String(b.dataset.s === statusFilter));
    const list = filtered();
    $('orderCount').textContent = `${list.length} הזמנות`;
    const tb = $('ordersTable').tBodies[0]; tb.replaceChildren();
    for (const o of list) {
      const c = o.customer || {};
      const isOpen = open.has(o.orderNumber);
      const row = h('tr', { class: 'o', tabindex: 0, 'aria-expanded': String(isOpen), onclick: () => { open.has(o.orderNumber) ? open.delete(o.orderNumber) : open.add(o.orderNumber); renderOrders(); },
        onkeydown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === row) { e.preventDefault(); row.click(); } } },
        h('td', { 'data-l': 'תאריך', class: 'date' }, h('span', { class: 'chev', 'aria-hidden': 'true', text: '◀' }), h('bdi', { dir: 'ltr', text: fmtDate(o.createdAt) })),
        h('td', { 'data-l': 'מס׳ הזמנה', class: 'num', text: o.orderNumber }),
        h('td', { 'data-l': 'לקוח', text: c.name || '' }),
        h('td', { 'data-l': 'טלפון', class: 'phone', dir: 'ltr', text: c.phone || '' }),
        h('td', { 'data-l': 'פריטים', text: itemsSummary(o) }),
        h('td', { 'data-l': 'סה״כ', class: 'tot', text: shekel(o.total) }),
        h('td', { 'data-l': 'תשלום' }, h('span', { text: METHOD[o.paymentMethod] || o.paymentMethod }), ' ', h('span', { class: 'st' + (o.paymentStatus === 'paid' ? '' : ' st--pending'), text: PAYST[o.paymentStatus] || '' })),
        h('td', { 'data-l': 'סטטוס' }, statusSelect(o)));
      tb.append(row);
      if (isOpen) tb.append(detailRow(o));
    }
  }

  // ---------- messages (inbox) ----------
  const TSTATUS = { open: 'פתוח', resolved: 'טופל', archived: 'ארכיון' };
  let THREADS = [], msgFilter = 'all', selectedId = null, msgConfigured = true;
  const drafts = {};
  const inbox = $('inbox');
  const lastMsg = (t) => (t.messages || [])[(t.messages || []).length - 1] || {};
  const snippet = (t) => (t.subject || lastMsg(t).body || '').replace(/\s+/g, ' ').slice(0, 90);

  function updateBadge() {
    const n = THREADS.filter((t) => t.unread && t.status !== 'archived').length;
    const b = $('msgBadge'); b.textContent = String(n); b.hidden = n === 0;
    b.setAttribute('aria-label', `${n} הודעות שלא נקראו`);
  }
  async function loadMessages() {
    try {
      const d = await api('/api/admin/messages/');
      const b = $('msgBanner');
      msgConfigured = d.configured;
      if (!d.configured) { b.hidden = false; b.textContent = 'תיבת ההודעות עדיין לא הוגדרה. כדי לקבל כאן פניות מהאתר יש לחבר Vercel Blob פרטי לפרויקט (ראו ADMIN_SETUP.md). בינתיים הפניות ממשיכות להגיע למייל כרגיל.'; $('msgBody').hidden = true; return; }
      b.hidden = true; $('msgBody').hidden = false;
      THREADS = d.threads; renderMessages();
    } catch (e) { $('msgBanner').hidden = false; $('msgBanner').textContent = errText(e.code); }
  }

  const mpills = $('msgPills');
  const MFILTERS = [['all', 'הכל'], ['unread', 'לא נקראו'], ['open', 'פתוחות'], ['resolved', 'טופלו'], ['archived', 'ארכיון']];
  for (const [k, label] of MFILTERS) mpills.append(h('button', { class: 'pill', type: 'button', 'data-s': k, 'aria-pressed': String(k === 'all'), text: label, onclick: () => { msgFilter = k; renderMessages(); } }));
  $('msgSearch').addEventListener('input', renderMessages);

  const threadMatches = (t) => {
    if (msgFilter === 'all' && t.status === 'archived') return false;
    if (msgFilter === 'unread' && !(t.unread && t.status !== 'archived')) return false;
    if (['open', 'resolved', 'archived'].includes(msgFilter) && t.status !== msgFilter) return false;
    const q = $('msgSearch').value.trim().toLowerCase();
    return !q || [t.customerName, t.customerEmail, t.subject, ...(t.messages || []).map((m) => m.body)].join(' ').toLowerCase().includes(q);
  };

  function renderMessages() {
    updateBadge();
    for (const b of mpills.children) b.setAttribute('aria-pressed', String(b.dataset.s === msgFilter));
    const list = THREADS.filter(threadMatches);
    const ul = $('threadList'); ul.replaceChildren();
    if (!list.length) ul.append(h('li', { class: 'muted empty', text: THREADS.length ? 'אין שיחות מתאימות.' : 'עדיין אין הודעות.' }));
    for (const t of list) {
      ul.append(h('li', {}, h('button', { type: 'button', class: 'thread' + (t.unread ? ' is-unread' : '') + (t.id === selectedId ? ' is-sel' : ''), 'aria-current': t.id === selectedId ? 'true' : false, onclick: () => selectThread(t.id) },
        h('span', { class: 'thread__top' },
          h('span', { class: 'thread__name' }, t.unread ? h('span', { class: 'dot', role: 'img', 'aria-label': 'לא נקרא' }) : null, h('span', { text: t.customerName || t.customerEmail })),
          h('bdi', { class: 'thread__date', dir: 'ltr', text: fmtDate(t.updatedAt) })),
        h('span', { class: 'thread__mail', dir: 'ltr', text: t.customerEmail }),
        h('span', { class: 'thread__snip' }, h('span', { class: 'thread__snipt', text: snippet(t) }), h('span', { class: 'st st--' + t.status, text: TSTATUS[t.status] || t.status })))));
    }
    renderDetail();
  }

  async function patchThread(t, patch) {
    const d = await api('/api/admin/messages/', 'PATCH', { threadId: t.id, ...patch });
    Object.assign(t, d.thread);
    return d.thread;
  }
  function selectThread(id) {
    selectedId = id; inbox.classList.add('show-detail');
    const t = THREADS.find((x) => x.id === id);
    renderMessages();
    if (t && t.unread) { t.unread = false; renderMessages(); patchThread(t, { unread: false }).catch(() => { t.unread = true; renderMessages(); }); }
  }

  function bubble(m) {
    return h('div', { class: 'bub bub--' + m.direction },
      h('div', { class: 'bub__who' }, h('span', { text: m.senderName || '' }), h('bdi', { dir: 'ltr', text: fmtDate(m.sentAt) })),
      h('div', { class: 'bub__body', text: m.body }));
  }

  function renderDetail() {
    const box = $('inboxDetail');
    const t = THREADS.find((x) => x.id === selectedId);
    if (!t) { box.replaceChildren(h('p', { class: 'muted placeholder', text: 'בחרו שיחה מהרשימה.' })); inbox.classList.remove('show-detail'); return; }
    const sel = h('select', { 'aria-label': 'סטטוס שיחה', onchange: async () => {
      sel.disabled = true;
      try { await patchThread(t, { status: sel.value }); renderMessages(); } catch (e) { sel.value = t.status; alert(errText(e.code)); sel.disabled = false; }
    } }, Object.entries(TSTATUS).map(([k, v]) => h('option', { value: k, text: v })));
    sel.value = t.status;
    const tog = h('button', { class: 'btn btn--ghost', type: 'button', text: 'סמן כלא נקרא', onclick: async () => {
      tog.disabled = true;
      try { await patchThread(t, { unread: true }); renderMessages(); } catch (e) { alert(errText(e.code)); tog.disabled = false; }
    } });
    const ta = h('textarea', { rows: 4, maxlength: 5000, 'aria-label': 'תשובה ללקוח', placeholder: 'כתבו תשובה…', oninput: () => { drafts[t.id] = ta.value; } });
    ta.value = drafts[t.id] || '';
    const note = h('p', { class: 'msg msg--err', role: 'alert', hidden: true });
    const send = h('button', { class: 'btn', type: 'button', text: 'שלח תשובה במייל', onclick: async () => {
      note.hidden = true;
      if (!ta.value.trim()) { note.textContent = errText('invalid_body'); note.hidden = false; return; }
      send.disabled = true; send.textContent = 'שולח…';
      try { const d = await api('/api/admin/messages/', 'POST', { action: 'reply', threadId: t.id, body: ta.value }); Object.assign(t, d.thread); delete drafts[t.id]; renderMessages(); }
      catch (e) { note.textContent = errText(e.code); note.hidden = false; send.disabled = false; send.textContent = 'שלח תשובה במייל'; }
    } });
    const log = h('div', { class: 'bubbles' }, (t.messages || []).map(bubble));
    box.replaceChildren(
      h('div', { class: 'dhead' },
        h('button', { class: 'btn btn--ghost back', type: 'button', text: 'חזרה לרשימה', onclick: () => { inbox.classList.remove('show-detail'); } }),
        h('div', { class: 'dhead__who' }, h('h2', { text: t.customerName || '' }),
          h('p', { class: 'ltr dmail' }, h('a', { href: 'mailto:' + encodeURIComponent(t.customerEmail || ''), text: t.customerEmail || '' })),
          t.customerPhone ? h('p', { class: 'ltr dmail', text: t.customerPhone }) : null,
          h('p', { class: 'muted' }, t.subject || '', t.orderId && !String(t.subject || '').includes(t.orderId) ? [' · הזמנה ', h('bdi', { dir: 'ltr', text: t.orderId })] : null)),
        h('div', { class: 'dhead__act' }, sel, tog)),
      log,
      h('div', { class: 'composer' }, ta, note, h('div', { class: 'composer__foot' }, send,
        h('small', { class: 'muted' }, 'התשובה נשלחת ממייל תלתן. תשובות הלקוח יגיעו אל ', h('bdi', { dir: 'ltr', text: 'Tiltanbooks@gmail.com' }), '.'))));
    log.scrollTop = log.scrollHeight;
  }

  // new message drawer
  const mform = $('msgForm');
  const mmsg = $('msgFormMsg');
  const setMMsg = (text) => { mmsg.textContent = text || ''; mmsg.hidden = !text; };
  let mOrderId = '', mFocus = null;
  function openNewMsg(pre = {}) {
    mFocus = document.activeElement; mOrderId = pre.orderId || ''; setMMsg('');
    $('m_name').value = pre.name || ''; $('m_email').value = pre.email || ''; $('m_subject').value = pre.subject || ''; $('m_body').value = '';
    $('scrim').hidden = false; $('msgDrawer').hidden = false; (pre.name ? $('m_body') : $('m_name')).focus();
  }
  function closeNewMsg() { $('msgDrawer').hidden = true; $('scrim').hidden = $('drawer').hidden; if (mFocus && mFocus.focus) mFocus.focus(); }
  $('newMsg').addEventListener('click', () => openNewMsg());
  $('msgDrawerClose').addEventListener('click', closeNewMsg);
  $('scrim').addEventListener('click', () => { if (!$('msgDrawer').hidden) closeNewMsg(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('msgDrawer').hidden) closeNewMsg(); });
  mform.addEventListener('submit', async (e) => {
    e.preventDefault(); setMMsg('');
    const body = { action: 'new', customerName: $('m_name').value.trim(), customerEmail: $('m_email').value.trim(), subject: $('m_subject').value.trim(), body: $('m_body').value, ...(mOrderId ? { orderId: mOrderId } : {}) };
    const btn = $('msgSend'); btn.disabled = true; btn.textContent = 'שולח…';
    try {
      const d = await api('/api/admin/messages/', 'POST', body);
      THREADS.unshift(d.thread); selectedId = d.thread.id; msgFilter = 'all'; $('msgSearch').value = '';
      closeNewMsg(); inbox.classList.add('show-detail'); renderMessages();
    } catch (err) { setMMsg(errText(err.code)); }
    finally { btn.disabled = false; btn.textContent = 'שליחה'; }
  });

  // CSV export of the currently filtered list (UTF-8 BOM so Excel reads Hebrew).
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s))) s = "'" + s; // spreadsheet formula guard
    return '"' + s.replace(/"/g, '""') + '"';
  };
  $('exportCsv').addEventListener('click', () => {
    const head = ['תאריך', 'מספר הזמנה', 'שם', 'דוא״ל', 'טלפון', 'כתובת', 'עיר', 'מיקוד', 'פריטים', 'סכום ביניים', 'משלוח', 'סה״כ', 'אמצעי תשלום', 'סטטוס תשלום', 'סטטוס הזמנה', 'הערות לקוח', 'הערות פנימיות'];
    const rows = filtered().map((o) => { const c = o.customer || {}; return [fmtDate(o.createdAt), o.orderNumber, c.name, c.email, c.phone, c.address, c.city, c.zip, itemsSummary(o), o.subtotal, o.shipping, o.total, METHOD[o.paymentMethod] || o.paymentMethod, PAYST[o.paymentStatus] || '', STATUS[o.status] || o.status, c.notes, o.adminNotes]; });
    const csv = '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = h('a', { href: url, download: `orders-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();
