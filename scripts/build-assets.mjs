// Generates favicon set + OG image from the logo. Output committed in public/.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const LOGO = 'src/assets/brand/logo_tiltan.png';
const GREEN = { r: 0x3d, g: 0x6b, b: 0x4f };
const CREAM = { r: 0xfa, g: 0xf6, b: 0xec, alpha: 1 };

// Clover occupies the top ~90px, centered around x=280..405 of the 506x310 logo.
const { data, info } = await sharp(LOGO).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
for (let y = 0; y < 82; y++) for (let x = 275; x < 410; x++) if (data[y * info.width + x] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const crop = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
console.log('clover bbox', crop);

const tinted = async (size, pad, bg) => {
  const inner = Math.round(size * (1 - pad * 2));
  const resized = await sharp(LOGO).extract(crop).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().png().toBuffer();
  const alpha = await sharp(resized).extractChannel(3).toBuffer();
  const flat = await sharp({ create: { width: inner, height: inner, channels: 3, background: GREEN } }).joinChannel(alpha).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } }).composite([{ input: flat, gravity: 'center' }]).png().toBuffer();
};
const T = { r: 0, g: 0, b: 0, alpha: 0 };
const p32 = await tinted(32, 0.04, T);
const p48 = await tinted(48, 0.04, T);
await sharp(p32).toFile('public/favicon-32.png');
await sharp(await tinted(192, 0.05, T)).toFile('public/icon-192.png');
await sharp(await tinted(512, 0.05, T)).toFile('public/icon-512.png');
await sharp(await tinted(180, 0.16, CREAM)).toFile('public/apple-touch-icon.png');
// .ico with embedded PNGs (32 + 48)
const imgs = [p32, p48]; const sizes = [32, 48];
const head = Buffer.alloc(6 + 16 * imgs.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
let off = head.length;
imgs.forEach((b, i) => { const o = 6 + 16 * i; head[o] = sizes[i]; head[o + 1] = sizes[i]; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
writeFileSync('public/favicon.ico', Buffer.concat([head, ...imgs]));
// SVG favicon: simplified clover (3 leaves + heart-shaped lower leaf) in brand green
writeFileSync('public/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="#3d6b4f"><ellipse cx="50" cy="20" rx="17" ry="15"/><ellipse cx="22" cy="46" rx="17" ry="14"/><ellipse cx="78" cy="46" rx="17" ry="14"/><path d="M50 40 L68 78 Q50 90 32 78 Z"/></g></svg>\n`);
// OG image 1200x630: logo on cream
const logo = await sharp(LOGO).resize({ height: 340 }).png().toBuffer();
await sharp({ create: { width: 1200, height: 630, channels: 4, background: CREAM } }).composite([{ input: logo, gravity: 'center' }]).png().toFile('public/og-default.png');
console.log('assets done');
