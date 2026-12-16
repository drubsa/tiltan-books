// Parses the two lecture-index .txt files (tab/line-separated, 5 fields per lecture) into src/data/iyunim.json
import { readFileSync, writeFileSync } from 'node:fs';
const DIR = process.env.SOURCE_DIR || 'data-source';
// Known typos in the source files (flagged in DRAFT_FLAGS.md). Only unambiguous fixes.
const DATE_FIXES = { '10.101913': '10.10.1913' };
function parse(file) {
  const lines = readFileSync(`${DIR}/resources/${file}`, 'utf8').replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const start = lines.indexOf('כרך') + 1;
  if (start <= 0) throw new Error('header not found in ' + file);
  const rows = lines.slice(start);
  if (rows.length % 5) throw new Error(`${file}: ${rows.length} fields not divisible by 5`);
  const out = [];
  for (let i = 0; i < rows.length; i += 5) {
    const [title, rawDate, place, ga, vol] = rows.slice(i, i + 5);
    const date = DATE_FIXES[rawDate] ?? rawDate;
    if (!/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(date)) throw new Error(`${file}: bad date "${date}" at row ${i / 5}`);
    const [d, m, y] = date.split('.').map(Number);
    out.push({ title: title.replace(/\s+/g, ' '), date, iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, place, ga: `GA ${parseInt(ga, 10)}`, volume: parseInt(vol, 10) });
  }
  return out;
}
const byVolume = parse('iyunim_lecture_index_by_volume.txt');
const byDate = parse('iyunim_lecture_index_by_date.txt');
const volumes = [];
for (let n = 1; n <= 14; n++) volumes.push({ n, lectures: byVolume.filter((l) => l.volume === n) });
const key = (l) => [l.title, l.date, l.volume].join('|');
const a = new Set(byVolume.map(key)), b = new Set(byDate.map(key));
const mismatch = [...a].filter((k) => !b.has(k)).concat([...b].filter((k) => !a.has(k)));
console.log(`by volume: ${byVolume.length} lectures; by date: ${byDate.length}; mismatches between files: ${mismatch.length}`);
if (mismatch.length) console.log(mismatch);
writeFileSync('src/data/iyunim.json', JSON.stringify({ total: byVolume.length, volumes, byDate }, null, 1));
