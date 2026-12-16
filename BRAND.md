# BRAND — Tiltan Books (תלתן הוצאה לאור)

Anchor: the hand-lettered "תלתן" logo with its four-leaf clover (`src/assets/brand/logo_tiltan.png`). It is kept unaltered (black on transparent). The clover was cropped out of it for the favicon set (`scripts/build-assets.mjs`, re-run with `npm run assets`).

## Palette (taken from the original Wix site, tiltanbooks.com)
| Token | Hex | Use / source in original |
|---|---|---|
| `--cream` | `#f6f0de` | page + header + hero bg; sampled from screenshots / `--bg-overlay` rgb(246,240,222) |
| `--paper` | `#faf8f0` | light band, cards; rgb(250,248,240) in page CSS |
| `--white` | `#fefdfb` | nav tabs (screenshot sample) |
| `--sand` | `#ede8d8` | footer, badges, table heads; Wix `color_22`. Active nav tab `#ede9e1` |
| `--tan` | `#d5c5ad` | tan band (series, contact strip); rgb(213,197,173) in page CSS |
| `--line` | `#dbd3bf` | hairlines; Wix `color_23` |
| `--edge` | `#8a7f62` | control borders (darkened Wix `color_24` #ada284 for 3:1) |
| `--teal` | `#104249` | links, CTA buttons, cart icon — the original's link/CTA text colour (inline `#104249`) |
| `--teal-dark` | `#0b2f34` | button hover (derived) |
| `--head` | `#6b533f` | headings — original inline `#6B533F` |
| `--head-red` | `#662715` | headings on tan bands — Wix `color_34` / screenshot |
| `--earth` | `#784622` | prices, accents — Wix `color_30` |
| `--ink` / `--muted` | `#444444` / `#605e5e` | nav text / body text (original `--txt:68,68,68`, Wix `color_14`) |
| `--focus` | `#1f5fbf` | focus ring (3px) |

Contrast is AA throughout (muted on cream ≈ 5.9:1, head on cream ≈ 6.3:1, teal on cream ≈ 10:1, white on teal ≈ 11:1). The `035244_*~mv2.png` 200×200 tiles in the original audit are translucent pink/teal overlays, not the flat cream page background, so no texture is used.

### Added: original buttons / pills
| Token | Value | Use |
|---|---|---|
| `--btn-teal` / `--btn-teal-dark` | `#439ba0` / `#37858a` (hover, derived) | Ecwid add-to-cart / buy buttons on book pages (`.buy .ecsp`), white text, 2px radius, Varela Round. White on #439ba0 is ≈3.4:1 (original colour kept; below AA for normal text). |
| `--pill` | `#dce9b0` | light-green pill bg (iyunim index tabs and volume links), 999px radius, italic |
| `--pill-blue` / `--pill-brown` | `#2b689c` / `#784622` | pill text (blue ≈4.6:1, brown ≈6:1 on pill) |
| h1 on /iyunim/ | `#104249` | page heading |

## Fonts (self-hosted via @fontsource, Hebrew + Latin subsets)
- Headings and body/UI: **Varela Round** 400 (the original's inline `font-family: varela round`), one weight only — headings are not synthesised bold.
- Fallback: Arial Hebrew / Arial / Segoe UI / system-ui.
- Frank Ruhl Libre and Assistant were removed.

## Shape & motion
Original look: square-cornered (2px) buttons, chips and cards; full-width tab nav (white tabs, active `#ede9e1`) under a logo + italic tagline row; teal CTA. Motion minimal, disabled under `prefers-reduced-motion`.

## Favicons / images
`public/favicon.ico` (32+48), `favicon.svg` (simplified clover), `favicon-32.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180, on cream), `og-default.png` (1200×630 logo on cream).

## Draft copy styling
Unverified text is wrapped in `<mark class="draft" data-draft>`: dashed earth-coloured outline + faint tint. Footer checkbox toggles it; default is set by `showDraftsByDefault` in `src/config.ts`.
