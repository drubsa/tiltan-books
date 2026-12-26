import type { ImageMetadata } from 'astro';
import booksJson from '../data/books.json';
import iyunimJson from '../data/iyunim.json';

export type Book = (typeof booksJson)[number] & { descriptionRaw?: string | null };
export type Lecture = (typeof iyunimJson.byDate)[number];

export const CATEGORY_KEYS = {
  'מדע הרוח': 'spirit',
  'עיונים אזוטריים': 'esoteric',
  'מדע ורפואה': 'science',
  'חינוך ולדורף': 'waldorf',
  'ספרי יסוד באנתרופוסופיה': 'foundations',
} as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[keyof typeof CATEGORY_KEYS];
export const CATEGORY_ORDER: CategoryKey[] = ['spirit', 'foundations', 'waldorf', 'esoteric', 'science'];
export const catKey = (b: Book): CategoryKey => CATEGORY_KEYS[b.category as keyof typeof CATEGORY_KEYS];

const covers = import.meta.glob<{ default: ImageMetadata }>('../assets/covers/*.{jpg,png,webp}', { eager: true });
export function coverOf(b: Book): ImageMetadata {
  const hit = Object.entries(covers).find(([p]) => p.endsWith('/' + b.cover));
  if (!hit) throw new Error('cover missing for ' + b.id);
  return hit[1].default;
}

const catIdx = (b: Book) => CATEGORY_ORDER.indexOf(catKey(b));
/** Catalog order: by category, series by volume, others alphabetical (he). */
export const books: Book[] = [...(booksJson as Book[])].sort(
  (a, b) => catIdx(a) - catIdx(b) || (a.volume ?? 0) - (b.volume ?? 0) || a.title.localeCompare(b.title, 'he'),
);
export const bookBySlug = (slug: string) => books.find((b) => b.slug === slug)!;
export const bookById = (id: string) => books.find((b) => b.id === id)!;
export const volumes = books.filter((b) => b.volume).sort((a, b) => a.volume! - b.volume!);
export const iyunim = iyunimJson;
export const lecturesOfVolume = (n: number) => iyunimJson.volumes.find((v) => v.n === n)?.lectures ?? [];
export const bookOfVolume = (n: number) => volumes.find((b) => b.volume === n)!;

export function related(b: Book, max = 4): Book[] {
  const same = books.filter((x) => catKey(x) === catKey(b));
  const i = same.findIndex((x) => x.id === b.id);
  // nearest neighbours in the (stable) category order, wrapping around
  const out: Book[] = [];
  for (let step = 1; out.length < Math.min(max, same.length - 1); step++) {
    const c = same[(i + step) % same.length];
    if (c.id !== b.id && !out.includes(c)) out.push(c);
  }
  return out;
}
export const bookPath = (b: Book) => `/books/${b.slug}/`;
export const priceFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
export const categoryPath = (k: CategoryKey) => `/books/category/${k}/`;
export const booksOfCategory = (k: CategoryKey) => books.filter((b) => catKey(b) === k);

const PLACEHOLDER = 'תיאור הספר יתווסף בקרוב.';
/** Short hover-tooltip text for a book card (undefined when there is no real description). */
export function tip(d: string | undefined): string | undefined {
  const s = (d ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === PLACEHOLDER) return undefined;
  if (s.length <= 200) return s;
  const cut = s.slice(0, 200);
  const i = cut.lastIndexOf(' ');
  return cut.slice(0, i > 120 ? i : 200).replace(/[\s,.;:!?\-–]+$/, '') + '…';
}
