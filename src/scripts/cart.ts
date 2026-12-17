// Lightweight client-side cart. State lives in localStorage under `tiltan_cart_v1` as [{id, qty}].
// Prices are never stored here: the server recomputes everything from its own catalog.
export const CART_KEY = 'tiltan_cart_v1';
export const CART_EVENT = 'tiltan:cart-changed';
export const MAX_QTY = 99;
export type CartLine = { id: string; qty: number };

let memory: CartLine[] = []; // fallback when localStorage is unavailable (private mode etc.)

const clean = (raw: unknown): CartLine[] => {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, number>();
  for (const l of raw) {
    const id = l && typeof (l as CartLine).id === 'string' ? (l as CartLine).id : '';
    const qty = Math.floor(Number(l && (l as CartLine).qty));
    if (!id || !(qty >= 1)) continue;
    byId.set(id, Math.min(MAX_QTY, (byId.get(id) ?? 0) + qty));
  }
  return [...byId].map(([id, qty]) => ({ id, qty }));
};

export function getCart(): CartLine[] {
  try {
    const v = localStorage.getItem(CART_KEY);
    return v ? clean(JSON.parse(v)) : [];
  } catch {
    return clean(memory);
  }
}

function save(lines: CartLine[]) {
  lines = clean(lines);
  memory = lines;
  try {
    if (lines.length) localStorage.setItem(CART_KEY, JSON.stringify(lines));
    else localStorage.removeItem(CART_KEY);
  } catch { /* keep in-memory copy */ }
  document.dispatchEvent(new CustomEvent(CART_EVENT, { detail: lines }));
}

export const totalQty = (lines: CartLine[] = getCart()) => lines.reduce((n, l) => n + l.qty, 0);

export function add(id: string, qty = 1) {
  const lines = getCart();
  const hit = lines.find((l) => l.id === id);
  if (hit) hit.qty = Math.min(MAX_QTY, hit.qty + qty);
  else lines.push({ id, qty: Math.min(MAX_QTY, qty) });
  save(lines);
}
export function setQty(id: string, qty: number) {
  if (!(qty >= 1)) return remove(id);
  save(getCart().map((l) => (l.id === id ? { id, qty: Math.min(MAX_QTY, Math.floor(qty)) } : l)));
}
export function remove(id: string) { save(getCart().filter((l) => l.id !== id)); }
export function clear() { save([]); }

/** Calls fn whenever the cart changes in this tab or any other tab. Returns an unsubscribe function. */
export function subscribe(fn: (lines: CartLine[]) => void) {
  const local = () => fn(getCart());
  const remote = (e: StorageEvent) => { if (e.key === CART_KEY || e.key === null) fn(getCart()); };
  document.addEventListener(CART_EVENT, local);
  window.addEventListener('storage', remote);
  return () => { document.removeEventListener(CART_EVENT, local); window.removeEventListener('storage', remote); };
}
