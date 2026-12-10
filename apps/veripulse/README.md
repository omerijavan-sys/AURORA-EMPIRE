# VeriPulse — Steps 1–3: Capture engine, Forensic Analyzer, public ledger & sharing

Zero-backend PWA that proves photos and voice notes are authentic and unedited. Next.js (App Router) + TypeScript +
Tailwind CSS v4 + Lucide. Everything runs in the browser: no server routes, no database, no API keys.

```bash
npm install
npm run dev        # http://localhost:3000 (camera and Web Crypto need https or localhost)
npm run typecheck
npm test           # crypto engine tests (Node 22+, no extra packages)
npm run build
```

Static hosting: `STATIC_EXPORT=1 npx next build` writes a plain site to `out/`. `npm run export` builds it for
`/veripulse/` on the AURORA EMPIRE site (writes `../../veripulse`).

## How a proof works

1. **Capture**: a raw camera frame (lossless PNG) or a MediaRecorder voice note (max 60 s), taken straight from `getUserMedia`.
   The millisecond timestamp is taken the instant the frame/recording ends.
2. **Fingerprint**: `crypto.subtle.digest("SHA-256")` over every byte of the blob.
3. **Sign**: a fresh ECDSA P-256 keypair per capture (`generateKey`, private key **non-extractable**, discarded after use)
   signs the canonical JSON payload: proof ID, SHA-256, size, MIME type, timestamp, device user agent / platform / language /
   time zone, and the SHA-256 fingerprint of the public key.
4. **Receipt**: `{ format, version, payload, signature: { alg: "ES256", value, publicKeyJwk } }`, saved as
   `<file>.veripulse.json` and in My Vault (`localStorage`, receipts + small photo thumbnails only, never the media).

## Verification verdicts

| Verdict | Meaning |
| --- | --- |
| VERIFIED AUTHENTIC | Signature valid for the embedded public key, key matches its signed fingerprint, file hash matches |
| TAMPERED / HASH MISMATCH | Receipt is genuine but the file's bytes differ from what was signed |
| INVALID SIGNATURE | The receipt was edited or its key swapped, so nothing in it can be trusted |

If no receipt is given, Verify looks the file's hash up in My Vault; it can also find a receipt by Proof ID or pasted JSON.
Files with no proof can be sealed (marked "imported", not "live capture").

### Limits of step 1 (be honest with users)

The key is generated in the browser for each capture, so a receipt proves the file is **unchanged since it was signed**
and that the receipt itself wasn't edited. It does not yet prove **who** signed it or that it came from a camera rather than
a script: anyone can make a new key and sign any file. Binding keys to a person or device (WebAuthn/passkeys, a published
key registry, or a timestamp authority) is the natural next step.

## Step 2: Forensic & AI Manipulation Analyzer

Any image dropped into Verify Media (with or without a receipt) gets three local layers:

1. **Cryptographic & metadata audit** (`lib/forensics/metadata.ts`, `markers.ts`): receipt check (dropped, pasted, or found in
   My Vault by hash), EXIF/XMP/IPTC via `exifreader`, plus a byte scan for C2PA/JUMBF, IPTC `trainedAlgorithmicMedia`,
   generator signatures (Midjourney, DALL·E, Sora, Stable Diffusion/A1111/ComfyUI, Firefly, Imagen…) and editors (Photoshop,
   Lightroom, GIMP, Snapseed, Canva…). Flags stripped metadata and modify-after-capture.
2. **Error Level Analysis** (`ela-core.ts`, `ela.worker.ts`): re-encodes at JPEG 90% in a Web Worker (`OffscreenCanvas`, with
   a main-thread fallback), stores the raw per-pixel RGB difference, and finds clusters of outlier 16×16 blocks. The viewer
   overlays the heatmap on the image; amplification (5–30×, default 18×) is a CSS brightness multiplier, so it's instant.
3. **Local AI model** (`ai.worker.ts`): `@huggingface/transformers` v4 running
   [onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX](https://huggingface.co/onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX)
   (ViT-Small, MIT). WebGPU (`q4f16`/`q4`) when available, otherwise WASM (`q8`), and it retries on WASM if WebGPU fails at
   run time. Weights and WASM binaries are cached in Cache Storage (`env.useBrowserCache`, `env.useWasmCache`). The first
   download (about 25–40 MB) is opt-in with a progress bar; after that it runs automatically. Output: sigmoid of the single
   logit = probability AI-generated.

`score.ts` combines them into a 0–100 Trust Score with an itemised breakdown. Only a valid receipt **from a live capture**
reaches 100 / CRYPTOGRAPHICALLY VERIFIED; a sealed imported file only proves it is unchanged since sealing. Everything else is
a heuristic and the UI says so. Reports can be saved to My Vault (`veripulse.reports.v1`) and exported as JSON.

## Step 3: Public ledger & sharing

- **Ledger API** (`functions/`, Cloudflare Pages Functions): `POST /api/proofs`, `GET /api/proofs/:id` (bumps
  `verified_count`), `GET /api/proofs?sha256=`. D1 via `env.DB` (`schema.sql`); in-memory store when no D1 is bound. The
  server re-verifies every ECDSA signature, caps bodies at 16 KB and rate-limits publishes per hashed IP. Media never leaves
  the browser.
- **Client fallback** (`src/lib/ledger.ts`): with no `/api` (next dev, static hosting, offline) proofs go to a localStorage
  ledger and the signed receipt rides in the link's `#p=` fragment, so certificates still verify anywhere.
- **Public certificate** `/verify/<id>` (and `/verify/?id=`): signature re-checked in the visitor's browser, trust score,
  live "times verified", and a drop zone to check a received file against the certified hash.
- **Publish & Share Proof** (Live Capture and My Vault): link, QR code, and a 1080×1350 PNG "Authenticity Seal" drawn on
  Canvas, with native share on mobile. The original file is never watermarked, because that would change its hash.
- **Install banner**: native install prompt where supported, Add to Home Screen instructions on iOS. The web app manifest
  is served at `/manifest.webmanifest` from `src/app/manifest.ts`.

Deploying to Cloudflare Pages + D1: see [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md) and `wrangler.toml`.

## Structure

```
src/
  lib/crypto/       encoding, canonical JSON, SHA-256, P-256 keys, createProof / verifyFile (pure, tested in Node)
  lib/vault.ts      localStorage vault + useVault hook (syncs across tabs)
  lib/device.ts     signed device metadata, secure-context check
  components/
    shell/          AppShell (header tabs on desktop, floating dock on mobile), Logo
    capture/        CaptureStudio, PhotoCapture, VoiceRecorder, useMediaStream
    receipt/        ReceiptCard (the Cryptographic Receipt)
    verify/         VerifyPanel, Dropzone, VerdictCard
    forensics/      useForensics, TrustScoreCard, MetadataLayer, ElaLayer (heatmap viewer), AiLayer
    vault/          VaultPanel, ReportRow
    ui/             Panel, Button, Badge, CopyButton
public/sw.js        offline cache for the app shell (never caches /api)
public/_redirects   Cloudflare Pages rewrite: /verify/* → certificate shell
functions/          Cloudflare Pages Functions for /api/proofs (+ _lib/ledger.ts shared logic)
schema.sql          D1 schema
wrangler.toml       Pages + D1 template
test/               node:test suites: crypto engine, forensics maths, ledger API on real SQLite
```
