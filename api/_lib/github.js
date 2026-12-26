// Minimal GitHub REST helper for the admin back office (fetch only). Never logs the token.
const REPO = () => process.env.GITHUB_ADMIN_REPO || 'drubsa/tiltan-books';
const BRANCH = () => process.env.GITHUB_ADMIN_BRANCH || 'main';
export const BOOKS_PATH = 'src/data/books.json';
export const githubConfigured = () => Boolean(process.env.GITHUB_ADMIN_TOKEN);

async function gh(path, { method = 'GET', body, raw = false } = {}) {
  const r = await fetch(`https://api.github.com/repos/${REPO()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_ADMIN_TOKEN}`,
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tiltan-admin',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    const e = new Error(`github_${r.status}`);
    e.status = r.status;
    throw e;
  }
  return raw ? r.text() : r.json();
}

export const readBooksFromGithub = async (ref = BRANCH()) => JSON.parse(await gh(`/contents/${BOOKS_PATH}?ref=${encodeURIComponent(ref)}`, { raw: true }));

// Same formatting as the checked-in file: 1-space indent, no trailing newline.
export const serializeBooks = (books) => JSON.stringify(books, null, 1);

/**
 * Atomic commit of books.json (+ optional image files) on the branch head.
 * build(books) -> { books, files?: [{path, buffer}], deletions?: [path] } ; may throw an Error with .code to abort.
 * On non-fast-forward the whole read/build/commit is retried once against the new head.
 */
export async function commitBooksChange(build, message) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const head = (await gh(`/git/ref/heads/${BRANCH()}`)).object.sha;
    const current = await readBooksFromGithub(head);
    const { books, files = [], deletions = [], result } = build(current);
    const commit = await gh(`/git/commits/${head}`);
    const entries = [{ path: BOOKS_PATH, mode: '100644', type: 'blob', content: serializeBooks(books) }];
    for (const f of files) {
      const blob = await gh('/git/blobs', { method: 'POST', body: { content: f.buffer.toString('base64'), encoding: 'base64' } });
      entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const p of deletions) entries.push({ path: p, mode: '100644', type: 'blob', sha: null });
    const tree = await gh('/git/trees', { method: 'POST', body: { base_tree: commit.tree.sha, tree: entries } });
    const created = await gh('/git/commits', { method: 'POST', body: { message, tree: tree.sha, parents: [head] } });
    try {
      await gh(`/git/refs/heads/${BRANCH()}`, { method: 'PATCH', body: { sha: created.sha, force: false } });
      return { sha: created.sha, result };
    } catch (e) {
      lastErr = e;
      if (e.status !== 422 && e.status !== 409) throw e; // not a non-fast-forward: give up
    }
  }
  throw lastErr;
}
