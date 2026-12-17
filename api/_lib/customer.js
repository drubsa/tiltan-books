// Server-side customer validation. Returns { ok:true, customer } or { ok:false, error, field }.
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‎‏‪-‮⁦-⁩]/g;
const clean = (v, max, multiline = false) => {
  if (typeof v !== 'string') return '';
  let s = v.replace(CTRL, '');
  if (!multiline) s = s.replace(/[\r\n\t]+/g, ' ');
  return s.replace(/[ \t]+/g, ' ').trim().slice(0, max);
};
const EMAIL = /^[^\s@<>"',;:()\[\]\\]+@[^\s@<>"',;:()\[\]\\]+\.[^\s@<>"',;:()\[\]\\.]{2,}$/;

export function validateCustomer(c) {
  if (!c || typeof c !== 'object') return { ok: false, error: 'invalid_customer', field: 'customer' };
  const customer = {
    email: clean(c.email, 120).toLowerCase(),
    name: clean(c.name, 80),
    phone: clean(c.phone, 30),
    address: clean(c.address, 160),
    city: clean(c.city, 60),
    zip: clean(c.zip, 12),
    notes: clean(c.notes, 500, true),
  };
  if (!EMAIL.test(customer.email)) return { ok: false, error: 'invalid_email', field: 'email' };
  if (customer.name.length < 2) return { ok: false, error: 'invalid_name', field: 'name' };
  if (customer.address.length < 3) return { ok: false, error: 'invalid_address', field: 'address' };
  if (customer.city.length < 2) return { ok: false, error: 'invalid_city', field: 'city' };
  if (customer.phone && !/^[0-9+\-()\s.]{5,30}$/.test(customer.phone)) return { ok: false, error: 'invalid_phone', field: 'phone' };
  if (customer.zip && !/^[0-9A-Za-z\- ]{3,12}$/.test(customer.zip)) return { ok: false, error: 'invalid_zip', field: 'zip' };
  return { ok: true, customer };
}
