# VeriPulse — Step 1: Capture & Hashing Engine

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
    vault/          VaultPanel
    ui/             Panel, Button, Badge, CopyButton
public/sw.js        offline cache for the app shell
test/               node:test suite for the crypto engine
```
