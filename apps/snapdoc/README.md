# SnapDoc Studio

Mobile-first document scanner, OCR text extractor, PDF builder and receipt/contract analyzer that runs 100% in the
browser. Next.js 15 (App Router, static export) + TypeScript + Tailwind CSS v4 + Lucide.

## What it does

1. **Scanner Studio**: capture with the camera (`getUserMedia`, live gold edge guide, torch, multi-page) or upload,
   drop or paste images. Automatic page detection, draggable corner crop with a loupe and perspective correction, 90°
   rotation, and Canvas filters: **Magic Document** (adaptive B&W with shadow removal), **Grayscale Clean**,
   **Color Enhance**.
2. **OCR & document intelligence**: `tesseract.js` in a web worker with live progress, selectable/copyable text, a cyan
   word-box overlay, and automatic classification into **Receipt/Invoice** (merchant, date, items, subtotal, VAT,
   total, payment method, due date, expense alerts) or **Contract/Notice** (parties, obligations, deadlines, fees,
   red-flag clauses with plain-English explanations and a risk score).
3. **PDF & signature**: `pdf-lib` builds a multi-page PDF (A4, Letter or fit) with an invisible OCR text layer so it is
   searchable; draw a smooth vector signature and drag it onto any page.
4. **Local encrypted vault**: IndexedDB, AES-256-GCM per record and image, optional passcode lock, instant full-text
   search, expense totals by category, CSV export.
5. **Optional sync**: end-to-end encrypted, text-only records through Cloudflare Pages Functions + D1
   (`functions/api/docs`, `schema.sql`, `wrangler.toml`), with automatic local fallback. See `DEPLOY-CLOUDFLARE.md`.

No paid APIs and no backend servers: the only network use is downloading the OCR engine once from jsDelivr and the
optional sync.

## Code map

| Path | |
| --- | --- |
| `src/lib/image/` | pixel pipeline (filters, perspective warp, edge detection) and canvas glue |
| `src/lib/ocr/engine.ts` | tesseract.js wrapper, pinned CDN paths, progress |
| `src/lib/intel/` | classifier, receipt extractor, contract analyzer |
| `src/lib/pdf/` | PDF builder and vector signature smoothing |
| `src/lib/vault/` | encrypted IndexedDB vault, passcode, search, CSV |
| `src/lib/sync/` | E2E-encrypted sync client and crypto |
| `functions/` | Cloudflare Pages Function for `/api/docs` |
| `src/components/` | Scanner Studio, page editor, document view, PDF/signature dialog, vault |

## Develop

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck
npm test             # node --test: image pipeline, analyzers, crypto, CSV, search, PDF, API
npm run build:pages  # static export in out/ for Cloudflare Pages
npm run export       # copy at /snapdoc on the AURORA EMPIRE site
```

The analyzers are rule-based and run offline. They highlight what to check; they are not legal or financial advice.
