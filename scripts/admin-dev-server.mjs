// Local test server: serves site-output statically and routes /api/** to the Vercel-style handlers in api/.
// Usage: ADMIN_PASSWORD=... ADMIN_LOCAL_STORE_DIR=.admin-local/orders node scripts/admin-dev-server.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve('site-output');
const API = resolve('api');
const PORT = Number(process.argv[2] || process.env.PORT || 4321);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff' };

const exists = async (p) => { try { return (await stat(p)).isFile(); } catch { return false; } };

async function routeApi(pathname) {
  const rel = pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
  if (!rel || rel.includes('..') || rel.split('/').some((s) => s.startsWith('_'))) return null;
  const file = join(API, rel + '.js');
  return (await exists(file)) ? file : null;
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { res.statusCode = 400; return res.end('bad request'); }
  try {
    if (pathname.startsWith('/api/')) {
      const file = await routeApi(pathname);
      if (!file) { res.statusCode = 404; res.setHeader('Content-Type', 'application/json'); return res.end('{"error":"not_found"}'); }
      req.query = Object.fromEntries(url.searchParams);
      // Let handlers read the stream themselves (readJson falls back to it when req.body is undefined).
      const mod = await import(pathToFileURL(file).href);
      return await mod.default(req, res);
    }
    let p = normalize(join(ROOT, pathname));
    if (!p.startsWith(ROOT)) { res.statusCode = 403; return res.end('forbidden'); }
    if (pathname.endsWith('/')) p = join(p, 'index.html');
    else if (!extname(p)) {
      if (await exists(join(p, 'index.html'))) { res.statusCode = 308; res.setHeader('Location', pathname + '/' + url.search); return res.end(); }
    }
    if (!(await exists(p))) { res.statusCode = 404; res.setHeader('Content-Type', TYPES['.html']); return res.end(await readFile(join(ROOT, '404.html')).catch(() => 'not found')); }
    res.setHeader('Content-Type', TYPES[extname(p)] || 'application/octet-stream');
    res.end(await readFile(p));
  } catch (e) {
    console.error('dev-server error:', e);
    if (!res.headersSent) res.statusCode = 500;
    res.end('server error');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`admin dev server: http://localhost:${PORT}/admin/  (store: ${process.env.ADMIN_LOCAL_STORE_DIR || 'none'})`));
