// /cart/: renders the native cart, validates the customer form and runs the selected payment method.
// Each payment method is one entry in METHODS (activate/deactivate), so another gateway can be added
// (e.g. Grow / Morning) by adding a method object + a <div data-panel="..."> in cart.astro.
import { getCart, setQty, remove, clear, subscribe, MAX_QTY } from './cart';

type Catalog = Record<string, { title: string; price: number; href: string; thumb: string }>;
const cfg = JSON.parse(document.getElementById('cart-config')!.textContent!) as {
  catalog: Catalog; shipping: number; contact: { email: string; phone: string }; msg: Record<string, string>;
};
const M = cfg.msg;
const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const empty = $('[data-empty]'), main = $('[data-main]'), done = $('[data-done]');
const linesEl = $('[data-lines]'), form = $<HTMLFormElement>('[data-form]'), srStatus = $('[data-sr-status]');
const formError = $('[data-form-error]'), submitError = $('[data-submit-error]');

const money = (agorot: number) => `${agorot % 100 === 0 ? agorot / 100 : (agorot / 100).toFixed(2)} ₪`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = String(v); else if (k in n) (n as any)[k] = v; else n.setAttribute(k, String(v));
  }
  n.append(...kids);
  return n;
};
const announce = (s: string) => { srStatus.textContent = ''; setTimeout(() => (srStatus.textContent = s), 30); };

// ---------- cart rendering ----------
let finished = false;
const knownCart = () => getCart().filter((l) => cfg.catalog[l.id]);
const totals = () => {
  const subtotal = knownCart().reduce((n, l) => n + Math.round(cfg.catalog[l.id].price * 100) * l.qty, 0);
  const shipping = cfg.shipping * 100;
  return { subtotal, shipping, total: subtotal + shipping };
};

function render() {
  if (finished) return;
  const unknown = getCart().filter((l) => !cfg.catalog[l.id]);
  if (unknown.length) { unknown.forEach((l) => remove(l.id)); return; }
  const cart = knownCart();
  empty.hidden = cart.length > 0;
  main.hidden = cart.length === 0;
  const active = document.activeElement as HTMLElement | null;
  const keep = active?.dataset?.act ? { id: active.dataset.id, act: active.dataset.act } : null;
  linesEl.replaceChildren(...cart.map((l) => {
    const b = cfg.catalog[l.id];
    const unit = Math.round(b.price * 100);
    const btn = (act: string, label: string, text: string, disabled = false) =>
      el('button', { type: 'button', class: 'qty__btn', 'aria-label': `${label}: ${b.title}`, disabled }, text) as HTMLButtonElement;
    const dec = btn('dec', M.dec, '−', l.qty <= 1), inc = btn('inc', M.inc, '+', l.qty >= MAX_QTY);
    const rm = el('button', { type: 'button', class: 'cart-line__remove', 'aria-label': `${M.remove}: ${b.title}` }, M.remove) as HTMLButtonElement;
    [[dec, 'dec'], [inc, 'inc'], [rm, 'rm']].forEach(([n, a]) => { (n as HTMLElement).dataset.act = a as string; (n as HTMLElement).dataset.id = l.id; });
    dec.onclick = () => setQty(l.id, l.qty - 1);
    inc.onclick = () => setQty(l.id, l.qty + 1);
    rm.onclick = () => { remove(l.id); announce(`${M.removed}: ${b.title}`); };
    const img = el('img', { src: b.thumb, alt: '', width: 60, height: 85, loading: 'lazy', decoding: 'async' });
    return el('li', { class: 'cart-line' },
      el('a', { href: b.href, class: 'cart-line__img', tabIndex: -1, 'aria-hidden': 'true' }, img),
      el('div', { class: 'cart-line__info' },
        el('a', { href: b.href, class: 'cart-line__title' }, b.title),
        el('span', { class: 'cart-line__unit' }, `${M.unitPrice}: ${money(unit)}`)),
      el('div', { class: 'qty', role: 'group', 'aria-label': `${M.qty}: ${b.title}` }, dec, el('output', { class: 'qty__n', 'aria-live': 'polite' }, String(l.qty)), inc),
      el('div', { class: 'cart-line__sum' }, el('span', { class: 'visually-hidden' }, `${M.lineTotal}: `), money(unit * l.qty)),
      rm);
  }));
  const tt = totals();
  $('[data-subtotal]').textContent = money(tt.subtotal);
  $('[data-shipping]').textContent = money(tt.shipping);
  $('[data-total]').textContent = money(tt.total);
  if (keep) {
    const again = linesEl.querySelector<HTMLElement>(`[data-id="${keep.id}"][data-act="${keep.act}"]:not(:disabled)`)
      ?? linesEl.querySelector<HTMLElement>(`[data-id="${keep.id}"][data-act="rm"], [data-act="rm"]`);
    if (again) again.focus(); else if (cart.length === 0) $('#cart-h1').focus();
  }
}

// ---------- form ----------
const fieldEls = [...form.querySelectorAll<HTMLInputElement>('[data-field]')];
const showErr = (n: HTMLElement | null, text: string) => { if (n) { n.textContent = text; n.hidden = !text; } };
function readCustomer() {
  const c: Record<string, string> = {};
  fieldEls.forEach((i) => (c[i.name] = i.value.trim()));
  c.notes = (form.elements.namedItem('notes') as HTMLTextAreaElement).value.trim();
  return c;
}
const rules: Record<string, (v: string) => boolean> = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(v),
  name: (v) => v.length >= 2,
  address: (v) => v.length >= 3,
  city: (v) => v.length >= 2,
};
function validateForm(): boolean {
  let first: HTMLInputElement | null = null;
  for (const i of fieldEls) {
    const rule = rules[i.name];
    const bad = !!rule && !rule(i.value.trim());
    i.setAttribute('aria-invalid', String(bad));
    const e = form.querySelector<HTMLElement>(`[data-error="${i.name}"]`);
    if (e) e.hidden = !bad;
    if (bad && !first) first = i;
  }
  showErr(formError, first ? M.errSummary : '');
  if (first) first.focus();
  return !first;
}
fieldEls.forEach((i) => i.addEventListener('input', () => {
  if (i.getAttribute('aria-invalid') === 'true' && rules[i.name]?.(i.value.trim())) {
    i.setAttribute('aria-invalid', 'false');
    const e = form.querySelector<HTMLElement>(`[data-error="${i.name}"]`); if (e) e.hidden = true;
  }
}));

// ---------- API ----------
class ApiError extends Error { constructor(public code: string, public status = 0) { super(code); } }
async function api(path: string, body?: unknown) {
  let r: Response;
  try {
    r = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new ApiError('network'); }
  let data: any = null;
  if ((r.headers.get('content-type') || '').includes('json')) { try { data = await r.json(); } catch { /* ignore */ } }
  if (!r.ok || !data) throw new ApiError(data?.error || 'unavailable', r.status);
  return data;
}
const payload = () => ({ items: knownCart().map((l) => ({ id: l.id, qty: l.qty })), customer: readCustomer() });
const contactLine = () => `${M.apiDown} ${cfg.contact.email} · ${cfg.contact.phone}`;

function showDone(orderNumber: string, text: string) {
  finished = true;
  clear();
  main.hidden = true; empty.hidden = true; done.hidden = false;
  $('[data-done-number]').textContent = orderNumber;
  $('[data-done-text]').textContent = text;
  window.scrollTo({ top: 0 });
  $('#done-h').focus();
}

// ---------- payment methods (one object per method) ----------
interface PayMethod { activate(): void | Promise<void>; deactivate?(): void }
const paypalNote = $('[data-paypal-note]');
const paypalBox = $('[data-paypal-buttons]');
let paypalState: 'idle' | 'loading' | 'ready' | 'off' = 'idle';

function loadSdk(clientId: string) {
  return new Promise<void>((resolve, reject) => {
    if ((window as any).paypal) return resolve();
    const s = document.createElement('script');
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=ILS&locale=he_IL&intent=capture&components=buttons`;
    s.async = true; s.onload = () => resolve(); s.onerror = () => reject(new Error('sdk'));
    document.head.appendChild(s);
  });
}
const note = (text: string) => { paypalNote.textContent = text; paypalNote.hidden = !text; };

const paypalMethod: PayMethod = {
  async activate() {
    if (paypalState !== 'idle') return;
    paypalState = 'loading';
    note(M.paypalLoading);
    let conf: any = null;
    try { conf = await api('/api/config'); } catch { /* API absent (local preview) or down */ }
    if (!conf?.paypalConfigured || !conf.paypalClientId) { paypalState = 'off'; note(M.paypalSoon); return; }
    try { await loadSdk(conf.paypalClientId); } catch { paypalState = 'off'; note(M.paypalFail); return; }
    const pp = (window as any).paypal;
    const common = {
      onClick: (_d: unknown, actions: any) => { submitError.hidden = true; return validateForm() ? actions.resolve() : actions.reject(); },
      createOrder: async () => {
        if (!validateForm()) throw new Error('invalid');
        const r = await api('/api/paypal/create-order', payload());
        return r.id as string;
      },
      onApprove: async (data: { orderID: string }) => {
        try {
          const r = await api('/api/paypal/capture-order', { orderId: data.orderID, customer: readCustomer() });
          showDone(r.orderNumber, M.okPaypal);
        } catch (e) {
          showErr(submitError, e instanceof ApiError && e.status === 402 ? M.paypalError : `${contactLine()}`);
          submitError.scrollIntoView({ block: 'center' });
        }
      },
      onError: () => { showErr(submitError, `${M.paypalError} ${cfg.contact.email} · ${cfg.contact.phone}`); },
    };
    const mk = (fundingSource: unknown, style: Record<string, unknown>) => pp.Buttons({ ...common, ...(fundingSource ? { fundingSource } : {}), style: { layout: 'vertical', shape: 'rect', tagline: false, ...style } });
    const group = (cls: string, labelText: string, id: string) => {
      const lab = el('p', { class: 'pp-label', id }, labelText);
      const slot = el('div', { class: 'pp-slot', role: 'group', 'aria-labelledby': id });
      const wrap = el('div', { class: cls }, lab, slot);
      paypalBox.appendChild(wrap);
      return slot;
    };
    paypalBox.replaceChildren();
    const card = mk(pp.FUNDING.CARD, { color: 'black', height: 48 });
    if (card.isEligible()) {
      await card.render(group('pp-group pp-group--card', M.payCardLabel, 'pp-card-label'));
      const alt = mk(pp.FUNDING.PAYPAL, { color: 'white', height: 36 });
      if (alt.isEligible()) await alt.render(group('pp-group pp-group--alt', M.payPaypalLabel, 'pp-alt-label'));
    } else {
      // Card not eligible: default stacked buttons so payment still works.
      const dflt = mk(null, { color: 'gold', height: 45 });
      if (dflt.isEligible()) {
        const slot = el('div', { class: 'pp-slot' });
        paypalBox.appendChild(slot);
        await dflt.render(slot);
      }
    }
    note(''); paypalState = 'ready';
  },
};

const manualMethod = (method: 'bank_transfer' | 'other'): PayMethod => ({
  activate() { /* nothing to load; submission is handled by the panel button */ },
});

const METHODS: Record<string, PayMethod> = { paypal: paypalMethod, bank_transfer: manualMethod('bank_transfer'), other: manualMethod('other') };

async function submitManual(method: 'bank_transfer' | 'other', btn: HTMLButtonElement) {
  submitError.hidden = true;
  if (!validateForm()) return;
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = M.sending;
  try {
    const hp = (form.elements.namedItem('website') as HTMLInputElement).value;
    const r = await api('/api/order/manual', { method, website: hp, ...payload() });
    showDone(r.orderNumber, method === 'bank_transfer' ? M.okBank : M.okOther);
  } catch (e) {
    showErr(submitError, e instanceof ApiError && e.status === 400 ? M.errSummary : contactLine());
    submitError.scrollIntoView({ block: 'center' });
    btn.disabled = false; btn.textContent = label;
  }
}

function selectMethod(id: string) {
  form.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== id));
  submitError.hidden = true;
  void METHODS[id]?.activate();
}
form.querySelectorAll<HTMLInputElement>('[data-pay]').forEach((r) => r.addEventListener('change', () => r.checked && selectMethod(r.value)));
form.querySelectorAll<HTMLButtonElement>('[data-submit-manual]').forEach((b) => b.addEventListener('click', () => submitManual(b.dataset.submitManual as 'bank_transfer' | 'other', b)));
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const sel = form.querySelector<HTMLInputElement>('[data-pay]:checked')?.value;
  const btn = sel && form.querySelector<HTMLButtonElement>(`[data-submit-manual="${sel}"]`);
  if (btn) void submitManual(sel as 'bank_transfer' | 'other', btn); else validateForm();
});

// ---------- boot ----------
render();
subscribe(render);
if (knownCart().length) void METHODS.paypal.activate();
else { /* load PayPal lazily once something is in the cart */
  const un = subscribe(() => { if (knownCart().length) { un(); void METHODS.paypal.activate(); } });
}
