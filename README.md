# Tiltan Books — new website (first draft)

Static Hebrew (RTL) site for תלתן הוצאה לאור, built with [Astro](https://astro.build). Output goes to `site-output/`. No trackers, no analytics, no third-party form service. Purchases stay on the existing Ecwid store (ID `12986297`).

## Commands
```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # regenerates DRAFT_FLAGS.md, then builds to site-output/
npm run preview    # serve site-output/
npm run data       # re-run cleanup: data-source/ -> src/data/*.json, redirects, DRAFT_FLAGS.md
npm run assets     # regenerate favicons + og-default.png from the logo
```
Requires Node 20+ (developed on Node 24).

## Structure
```
astro.config.mjs        site=https://www.tiltanbooks.com, outDir=site-output, sitemap
data-source/            raw inputs copied from the audit (catalog.json, lecture-index .txt files)
scripts/
  clean-catalog.mjs     catalog.json -> src/data/books.json (+ data-flags.json)
  parse-iyunim.mjs      lecture index .txt -> src/data/iyunim.json (14 volumes, 149 lectures)
  build-redirects.mjs   -> redirects.json + public/_redirects
  build-draft-flags.mjs -> DRAFT_FLAGS.md
  build-assets.mjs      favicons / og image
src/
  i18n/he.json, index.ts   all UI strings + t() helper
  config.ts                site constants (email, phone, Ecwid ids, draft default)
  data/                    GENERATED json (committed)
  assets/covers, brand     optimised by Astro Image (webp, never upscaled)
  layouts/Base.astro       <head>/SEO/OG/JSON-LD, header, footer, Ecwid loader
  components/              Header, Footer, BookCard, Cover, BuyWidget, Breadcrumbs, Rich
  lib/                     books helpers, JSON-LD builders, {{draft}} renderer
  pages/                   index, books/, books/[slug], iyunim/, subject-index, about, contact, cart, 404
public/                    favicons, robots.txt, _redirects, subject-index PDF
```
Pages built: home, `/books/`, 50 × `/books/<slug>/`, `/iyunim/`, `/subject-index/`, `/about/`, `/contact/`, `/cart/` (noindex), 404 = **58**. Sitemap lists 56 (404 and cart excluded).

## Adding a book
1. Add its Ecwid-export object to `data-source/catalog.json` (same fields: `product_id` like `p123456`, `title_he`, `author`, `price_ils`, `pages`, `ga_number`, `category`, `description`, `cover_file`, `product_page_url`, …).
2. Put the cover in `src/assets/covers/<product_id>.jpg|png`.
3. Add a stable Latin slug for its `product_id` in the `SLUGS` map in `scripts/clean-catalog.mjs` (slugs become public URLs — never change them later).
4. `npm run data && npm run build`. The book page, catalog card, sitemap entry, JSON-LD and redirect are generated. Categories must be one of the five existing ones (otherwise extend `CATEGORY_KEYS` in `src/lib/books.ts` + `categories` in `he.json`).

## Draft copy and data flags
Any text wrapped in `{{…}}` inside `he.json` renders as a dashed-outline "draft" mark and is listed in `DRAFT_FLAGS.md`. To launch: replace/approve the copy, remove the `{{ }}`, set `showDraftsByDefault: false` in `src/config.ts` (and remove the footer toggle if desired).

## i18n (adding English later)
- Hebrew is the default locale and lives at the root; English will live at `/en/…` (`localePath()` in `src/i18n/index.ts`).
- Add `src/i18n/en.json` with the same keys, register it in `locales`/`dirOf`/`ogLocale` in `src/i18n/index.ts`, add `src/pages/en/…` that mirror the Hebrew pages and call `useTranslations('en')` (pages already take all text through `t()`), add `<link rel="alternate" hreflang>` in `Base.astro` (placeholder comment there) and `locales: { he, en }` in the sitemap `i18n` option. Book data fields would need English titles/descriptions (`title_en_or_original` exists in the catalog but is empty).
- Long copy that is not in `he.json` yet: none; the lecture index titles and book data are Hebrew-only data files.

## Ecwid notes
- The script (`https://app.ecwid.com/script.js?12986297&data_platform=code&data_date=…`) is added **only on book pages and `/cart/`**, asynchronously after `window.load`. Home/catalog/other pages load no Ecwid code; there the header cart icon is a plain link to `/cart/`.
- Book pages render `div.ecsp.ecsp-SingleProduct-v2[data-single-product-id=<numeric id>]` (price, options, add-to-bag) and call `xProduct()`; the header gets `div.ec-cart-widget` + `xMinicart('style=','layout=Mini')`. `/cart/` hosts an Ecwid storefront container (`xProductBrowser`) so the cart/checkout pages (`#!/~/cart`) have a place to render.
- Fallback: every book page always shows a link to the Ecwid-hosted product page (`store12986297.company.site/...`); if the widget does not appear within 8 s, the link is emphasised. A `<noscript>` message links there too.
- **Not tested against the live store** (no network calls were made to Ecwid; no admin API, no accounts). At launch, in the Ecwid admin set the store/storefront page URL to `https://www.tiltanbooks.com/cart/` so the cart icon and "checkout" open there, and verify add-to-cart → checkout once.
- The "cart.noscript"/fallback host `store12986297.company.site` comes from the audit.

## Redirects
`public/_redirects` (Netlify / Cloudflare Pages, 301) and `redirects.json` (same data, for other hosts): every old `/online-store/<hebrew-slug>-p<id>` (raw and percent-encoded) → `/books/<slug>/`, `/tiltan-index` → `/subject-index/`, `/יצירת-קשר` (+ encoded) → `/contact/`, `/online-store` → `/books/`, `/home` → `/`. `/iyunim` is listed in `redirects.json` only: it equals `/iyunim/` on static hosts and a rule would loop on Netlify.

## Not included on purpose
Analytics, cookies banners (nothing to consent to), contact-form backend (a mailto form with a visible "טופס – יחובר בהמשך" note), English pages, deploy configuration.
