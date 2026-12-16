// Reproducible cleanup: ../audit/catalog.json -> src/data/books.json (+ src/data/data-flags.json)
import { readFileSync, writeFileSync } from 'node:fs';
const DIR = process.env.SOURCE_DIR || 'data-source';
const raw = JSON.parse(readFileSync(`${DIR}/catalog.json`, 'utf8'));

// Stable, readable Latin slugs. Never change an existing one (they are public URLs).
const SLUGS = {
  p98975730: 'knowledge-of-man-education', p99304458: 'waldorf-teaching-foundations', p99315064: 'healing-education',
  p99406823: 'waldorf-practice', p100305838: 'waldorf-booklet', p98885450: 'bees', p99269603: 'physics-part-1',
  p109028248: 'physics-part-2', p99308880: 'extending-medical-art', p99425508: 'spiritual-science-and-medicine',
  p654538942: 'nutrition-and-health', p98882747: 'apocalypse', p98885476: 'jesus-to-christ', p98885996: 'occult-physiology',
  p98888012: 'spiritual-beings-and-man', p98888018: 'christianity-as-mystical-fact', p98888023: 'evolution-realities',
  p99404487: 'shaping-destiny-after-death', p99404529: 'path-to-self-knowledge-threshold', p99406959: 'the-god-among-us',
  p99425257: 'man-as-sense-being', p99425271: 'human-temperaments', p99425403: 'metamorphoses-of-soul-life-2',
  p99425429: 'metamorphoses-of-soul-life', p101261633: 'cosmic-aspects-between-death-and-rebirth',
  p103990681: 'messages-beyond-the-threshold', p110983909: 'uniqueness-of-john-gospel', p114340787: 'mission-of-michael',
  p116120084: 'mission-of-folk-souls', p129029735: 'human-soul-world-evolution', p654538940: 'on-language-and-speech',
  p680701581: 'anthroposophical-leading-thoughts', p99404696: 'anthroposophy-from-the-foundation',
  p99404629: 'karmic-revelations', p99406667: 'from-the-akashic-record', p99708666: 'meditations-and-contemplative-sayings',
  p98888130: 'esoteric-studies-vol-01', p99221032: 'esoteric-studies-vol-02', p98975805: 'esoteric-studies-vol-03',
  p98975807: 'esoteric-studies-vol-04', p98975809: 'esoteric-studies-vol-05', p98975828: 'esoteric-studies-vol-06',
  p98975830: 'esoteric-studies-vol-07', p99221403: 'esoteric-studies-vol-08', p99221409: 'esoteric-studies-vol-09',
  p99221894: 'esoteric-studies-vol-10', p99221940: 'esoteric-studies-vol-11', p99322895: 'esoteric-studies-vol-12',
  p99240357: 'esoteric-studies-vol-13', p99240372: 'esoteric-studies-vol-14',
};
const VOL = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10, 'י"א': 11, 'י"ב': 12, 'י"ג': 13, 'י"ד': 14 };

const flags = [];
const flag = (id, title, kind, note) => flags.push({ id, title, kind, note });

const tidy = (s) => s.replace(/םםם/g, '').replace(/‏|‎/g, '').replace(/\s+/g, ' ').trim();
const PLACEHOLDER = 'תיאור הספר יתווסף בקרוב.';

const books = raw.map((b) => {
  const id = b.product_id.replace(/^p/, '');
  let title = tidy(b.title_he).replace(/^['׳`]+/, '').trim();
  if (title !== tidy(b.title_he)) flag(b.product_id, title, 'cleaned', 'Stray leading apostrophe removed from the title.');
  if (/ {2}/.test(b.title_he)) flag(b.product_id, title, 'cleaned', 'Double space in the title collapsed.');
  const out = {
    id, ecwidId: id, slug: SLUGS[b.product_id], title, author: b.author, translator: b.translator || null, isbn: b.isbn || null, compiledBy: b.compiled_by || null,
    price: b.price_ils, pages: b.pages ?? null, ga: b.ga_number ? b.ga_number.replace(/\s*,\s*/g, ', ') : null, category: b.category,
    cover: b.cover_file.replace(/^covers\//, ''), oldUrl: b.product_page_url, ecwidUrl: b.ecwid_hosted_url || null, volume: null, flags: [],
  };
  if (!out.slug) throw new Error('no slug for ' + b.product_id);

  // description
  let d = b.description ? tidy(b.description) : '';
  if (b.category === 'עיונים אזוטריים') {
    const m = title.match(/כרך\s+(.+)$/);
    out.volume = VOL[m[1].trim()] ?? null;
    if (!out.volume) throw new Error('volume parse ' + title);
    out.descriptionRaw = d || null; // concatenated table of contents; superseded by structured lecture index
    d = '';
    if (!b.description) { d = PLACEHOLDER; out.flags.push('missing-description'); flag(b.product_id, title, 'missing-description', 'No description on the original product page. Neutral placeholder used; the lecture list on the page comes from the lecture index files.'); }
    out.description = d;
    out.title = `עיונים אזוטריים — כרך ${m[1].trim()}`.replace('כרך כרך', 'כרך');
    return out;
  }
  // trailing "NNN עמודים|עמ." and "GA nnn[,GA nnn]" -> structured fields only when they were parsed
  const tail = d.match(/\s*(\d+)\s*(?:עמודים|עמ\.?)\s*((?:GA\s*\d+\s*,?\s*)+)?(מתוך)?\s*$/);
  if (tail) {
    if (Number(tail[1]) === out.pages) d = d.slice(0, tail.index).trim();
    if (tail[3]) { out.flags.push('truncated-description'); flag(b.product_id, title, 'truncated', 'Original description ends with a dangling "מתוך" (text appears cut off, probably a reference to a GA volume). Dangling word removed.'); }
  }
  // GA-only tail (no page count captured)
  d = d.replace(/\s+GA\s*\d+(?:\s*,\s*GA\s*\d+)*\s*$/, '').trim();
  if (b.product_id === 'p110983909') {
    // garbled page count "2 91 עמודים": do not guess
    d = d.replace(/\s*2 91 עמודים\s*$/, '').trim();
    out.pages = null; out.flags.push('garbled-pages');
    flag(b.product_id, title, 'garbled-pages', 'Original text read "2 91 עמודים" (garbled; could be 291 or 91 or other). Page count left empty and the garbled string removed from the visible description. Needs the real page count.');
  }
  if (d.includes('אווגנליון')) { d = d.replaceAll('אווגנליון', 'אוונגליון'); out.flags.push('typo-fixed'); flag(b.product_id, title, 'cleaned', 'Typo "אווגנליון" corrected to "אוונגליון" in the description.'); }
  if (d.split('(').length > d.split(')').length) { d += ')'; out.flags.push('unclosed-paren'); flag(b.product_id, title, 'cleaned', 'Description had an unclosed parenthesis "(ההרצאות ניתנו באוסלו בירת נורבגיה" — closing parenthesis added.'); }
  out.description = d;
  return out;
});

// per-book flags (data quality)
const byId = Object.fromEntries(books.map((b) => [b.id, b]));
const note = (id, kind, text) => { const b = byId[id]; if (!b) return; b.flags.push(kind); flag('p' + id, b.title, kind, text); };
note('99406959', 'seo-mismatch', 'On Wix/Ecwid this product carried another book\'s SEO title/description/structured data ("קווי יסוד לתיאוריה של ההכרה"). The new site uses its own real title and description; verify nothing else is wrong.');
note('99425271', 'compiled-by', 'Compiled/edited by קורט אנגלר-פאיה (from the description); no author field existed. Shown as "ליקט ועיבד" — verify wording.');
note('99708666', 'translator', 'Only book with a stated translator (אלישע אבשלום, from its description).');
note('116120084', 'source-note', 'Ecwid hosted page had no server-rendered data; audit took it from the rendered page. Spot-check price/description.');
for (const b of books) {
  if (!b.translator && b.id !== '99708666') b.flags.push('translator-unknown');
  if (/^[0-9]+$/.test(String(b.pages)) === false && b.volume === null && !b.flags.includes('garbled-pages')) b.flags.push('no-pages');
}

writeFileSync('src/data/books.json', JSON.stringify(books, null, 1));
writeFileSync('src/data/data-flags.json', JSON.stringify(flags, null, 1));
console.log(`books.json: ${books.length} books; ${flags.length} data flags`);
