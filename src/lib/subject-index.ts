import data from '../data/subject-index.json';

export const SUBJECT_PDF = '/subject_index_mafteach_inyanim.pdf';

export const LETTERS = [
  ['א', 'alef'], ['ב', 'bet'], ['ג', 'gimel'], ['ד', 'dalet'], ['ה', 'he'], ['ו', 'vav'], ['ז', 'zayin'],
  ['ח', 'het'], ['ט', 'tet'], ['י', 'yod'], ['כ', 'kaf'], ['ל', 'lamed'], ['מ', 'mem'], ['נ', 'nun'],
  ['ס', 'samekh'], ['ע', 'ayin'], ['פ', 'pe'], ['צ', 'tsadi'], ['ק', 'qof'], ['ר', 'resh'], ['ש', 'shin'], ['ת', 'tav'],
].map(([letter, slug]) => ({ letter, slug }));
export type LetterInfo = (typeof LETTERS)[number];

type RawItem = { kind: string; text: string; page?: number };
type RawEntry = { head: string; items: RawItem[] };

/** A display block: consecutive PDF line-wrapped text lines become one paragraph (words verbatim, joined by a single space). */
export type Block = { kind: 'p' | 'ref' | 'title' | 'xref'; text: string };
export type Entry = { id: string; head: string; blocks: Block[] };

export function toBlocks(items: RawItem[]): Block[] {
  const out: Block[] = [];
  for (const it of items) {
    if (it.kind === 'text') {
      const last = out[out.length - 1];
      if (last?.kind === 'p') last.text += ' ' + it.text;
      else out.push({ kind: 'p', text: it.text });
    } else if (it.kind === 'ref' || it.kind === 'title' || it.kind === 'xref') {
      out.push({ kind: it.kind, text: it.text });
    } else {
      throw new Error('unknown subject-index item kind: ' + it.kind);
    }
  }
  return out;
}

// Stable anchor ids follow the global order of the source file (e-1, e-2, ...).
const all: (Entry & { letter: string })[] = (data.entries as RawEntry[]).map((e, i) => ({
  id: `e-${i + 1}`,
  head: e.head,
  blocks: toBlocks(e.items),
  letter: e.head.trim()[0],
}));

const byLetter = new Map<string, Entry[]>(LETTERS.map((l) => [l.letter, []]));
for (const e of all) {
  const bucket = byLetter.get(e.letter);
  if (!bucket) throw new Error(`subject-index entry "${e.head}" does not start with a known letter`);
  bucket.push(e);
}

export const entriesOf = (letter: string): Entry[] => byLetter.get(letter) ?? [];
export const letterCounts = LETTERS.map((l) => ({ ...l, count: entriesOf(l.letter).length }));
export const letterPath = (l: LetterInfo) => `/subject-index/${l.slug}/`;
export const TOTAL_ENTRIES = all.length;
