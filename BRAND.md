# BRAND — Tiltan Books (תלתן הוצאה לאור)

Anchor: the hand-lettered "תלתן" logo with its four-leaf clover (`src/assets/brand/logo_tiltan.png`). It is kept unaltered (black on transparent). The clover was cropped out of it for the favicon set (`scripts/build-assets.mjs`, re-run with `npm run assets`).

## Palette
| Token | Hex | Use |
|---|---|---|
| `--cream` | `#faf6ec` | page background (warm paper) |
| `--paper` | `#fffdf7` | cards, header |
| `--sand` | `#efe7d3` | cover backdrop, bands |
| `--clover` | `#3d6b4f` | primary (buttons, active nav, favicon) |
| `--clover-dark` | `#2b4a37` | headings, links, footer/contact strip |
| `--sage` / `--sage-soft` | `#7d9a78` / `#e4ebdc` | borders, tinted sections |
| `--earth` | `#8c4e2a` | accent: prices, badges, link hover |
| `--earth-soft` | `#f2e1d2` | badges, notes, draft highlight |
| `--ink` / `--muted` | `#2b2a25` / `#5b594f` | text / secondary text |
| `--focus` | `#1f5fbf` | focus ring (always 3px) |

Contrast (WCAG AA, computed): ink on cream 13.3:1, muted on cream 6.5:1, clover on cream 5.7:1, white on clover 6.2:1, white on clover-dark 9.8:1, earth on cream 6.0:1, earth on earth-soft 5.1:1.

## Fonts (self-hosted via @fontsource, Hebrew + Latin subsets only)
- Headings: **Frank Ruhl Libre** 500/700 — warm, bookish Hebrew serif.
- Body/UI: **Assistant** 400/600/700 — clean, highly readable Hebrew sans.
- Fallback stacks: David Libre / Times for headings; Heebo / system-ui for body.

## Shape & motion
Rounded (10px) cards, pill buttons and chips, soft shadows; covers shown with a subtle shadow at natural size (low-res 300×400 covers are never upscaled). Motion is minimal and disabled under `prefers-reduced-motion`.

## Favicons / images
`public/favicon.ico` (32+48), `favicon.svg` (simplified clover), `favicon-32.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180, on cream), `og-default.png` (1200×630 logo on cream).

## Draft copy styling
Unverified text is wrapped in `<mark class="draft" data-draft>`: dashed earth-coloured outline + faint tint. Footer checkbox toggles it; default is set by `showDraftsByDefault` in `src/config.ts`.
