import { readFile } from 'node:fs/promises';
import { readJson, send } from '../_lib/http.js';
import { guard } from '../_lib/admin-auth.js';
import { githubConfigured, readBooksFromGithub, commitBooksChange } from '../_lib/github.js';

const CATEGORIES = ['מדע הרוח', 'ספרי יסוד באנתרופוסופיה', 'חינוך ולדורף', 'עיונים אזוטריים', 'מדע ורפואה'];
const MAX_IMAGE = 3 * 1024 * 1024;
const MAX_BODY = 4.4 * 1024 * 1024; // Vercel limit is 4.5MB
const NOTICE = 'השינויים נשמרו ויעלו לאתר תוך כדקה בערך.';

function sniff(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

class Bad extends Error { constructor(error, field) { super(error); this.error = error; this.field = field; } }

function readImage(cover) {
  if (cover === undefined || cover === null) return null;
  const data = typeof cover === 'string' ? cover : cover?.data;
  if (typeof data !== 'string') throw new Bad('invalid_image', 'cover');
  const b64 = data.replace(/^data:[^;]+;base64,/, '');
  if (b64.length > MAX_IMAGE * 1.4 || !/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw new Bad('image_too_large_or_invalid', 'cover');
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE) throw new Bad('image_too_large', 'cover');
  const ext = sniff(buffer);
  if (!ext) throw new Bad('unsupported_image_type', 'cover');
  return { buffer, ext };
}

function fields(b, { requireAll }) {
  const out = {};
  const has = (k) => b[k] !== undefined;
  if (requireAll || has('title')) {
    const t = typeof b.title === 'string' ? b.title.trim() : '';
    if (!t || t.length > 200) throw new Bad('invalid_title', 'title');
    out.title = t;
  }
  if (requireAll || has('price')) {
    const p = typeof b.price === 'string' && b.price.trim() !== '' ? Number(b.price) : b.price;
    if (typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 10000) throw new Bad('invalid_price', 'price');
    out.price = Math.round(p * 100) / 100;
  }
  if (has('pages')) {
    const raw = b.pages;
    if (raw === null || raw === '') out.pages = null;
    else {
      const n = typeof raw === 'string' ? Number(raw) : raw;
      if (!Number.isInteger(n) || n < 1 || n > 20000) throw new Bad('invalid_pages', 'pages');
      out.pages = n;
    }
  }
  if (has('ga')) {
    if (b.ga === null || b.ga === '') out.ga = null;
    else if (typeof b.ga === 'string' && b.ga.trim().length <= 20) out.ga = b.ga.trim();
    else throw new Bad('invalid_ga', 'ga');
  }
  if (requireAll || has('category')) {
    if (!CATEGORIES.includes(b.category)) throw new Bad('invalid_category', 'category');
    out.category = b.category;
  }
  if (has('description')) {
    if (typeof b.description !== 'string' || b.description.length > 5000) throw new Bad('invalid_description', 'description');
    out.description = b.description.trim();
  }
  return out;
}

async function loadBooks() {
  if (githubConfigured()) return { books: await readBooksFromGithub(), source: 'github' };
  return { books: JSON.parse(await readFile(new URL('../../src/data/books.json', import.meta.url), 'utf8')), source: 'bundled' };
}

export default async function handler(req, res) {
  const mutating = req.method !== 'GET';
  if (!guard(req, res, { mutating })) return;
  try {
    if (req.method === 'GET') {
      const { books, source } = await loadBooks();
      return send(res, 200, { books, categories: CATEGORIES, source, githubConfigured: githubConfigured() });
    }
    const body = await readJson(req, res, ['PUT', 'POST'], MAX_BODY);
    if (!body) return;
    if (!githubConfigured()) return send(res, 503, { error: 'github_not_configured' });

    if (req.method === 'PUT') {
      const id = typeof body.id === 'string' ? body.id : '';
      const f = fields(body, { requireAll: false });
      const img = readImage(body.cover);
      let title = '';
      const { sha } = await commitBooksChange((books) => {
        const i = books.findIndex((b) => b.id === id);
        if (i < 0) throw new Bad('book_not_found');
        const book = { ...books[i], ...f };
        title = book.title;
        const files = [];
        const deletions = [];
        if (img) {
          const name = `p${book.id}.${img.ext}`;
          const old = books[i].cover;
          files.push({ path: `src/assets/covers/${name}`, buffer: img.buffer });
          if (old && old !== name && !books.some((b, k) => k !== i && b.cover === old)) deletions.push(`src/assets/covers/${old}`);
          book.cover = name;
        }
        const next = [...books];
        next[i] = book;
        return { books: next, files, deletions, result: book };
      }, `Admin: update book ${body.title || id}`);
      return send(res, 200, { ok: true, commit: sha, title, notice: NOTICE });
    }

    // POST: new book
    const f = fields(body, { requireAll: true });
    if (body.cover === undefined || body.cover === null) throw new Bad('cover_required', 'cover');
    const img = readImage(body.cover);
    let slug = '';
    if (body.slug !== undefined && body.slug !== '' && body.slug !== null) {
      if (typeof body.slug !== 'string' || body.slug.length > 80 || !/^[a-z0-9-]+$/.test(body.slug)) throw new Bad('invalid_slug', 'slug');
      slug = body.slug;
    }
    const id = `n${Date.now()}`;
    const { sha, result } = await commitBooksChange((books) => {
      if (!slug) slug = `book-${id}`;
      if (books.some((b) => b.slug === slug)) throw new Bad('slug_taken', 'slug');
      const name = `p${id}.${img.ext}`;
      const book = {
        id, ecwidId: null, slug, title: f.title, author: 'רודולף שטיינר', translator: null, isbn: null, compiledBy: null,
        price: f.price, pages: f.pages ?? null, ga: f.ga ?? null, category: f.category, cover: name,
        oldUrl: null, ecwidUrl: null, volume: null, flags: [], description: f.description ?? '',
      };
      return { books: [...books, book], files: [{ path: `src/assets/covers/${name}`, buffer: img.buffer }], result: book };
    }, `Admin: add book ${f.title}`);
    return send(res, 201, { ok: true, commit: sha, id: result.id, slug: result.slug, notice: NOTICE });
  } catch (e) {
    if (e instanceof Bad) return send(res, e.error === 'book_not_found' ? 404 : 400, { error: e.error, field: e.field });
    console.log(`[admin books] ${req.method} error: ${e?.message}`);
    return send(res, 502, { error: 'github_error' });
  }
}
