# EchoVault — private voice notes, lectures & meetings

A zero-server-cost PWA that records or imports audio, transcribes it with **Whisper running 100% in the browser**,
and turns the transcript into study notes: summary, key takeaways, action items, key definitions and flip-card
flashcards. Recordings never leave the device. Next.js 15 (App Router, static export) + TypeScript + Tailwind CSS v4 +
Lucide. Optional Cloudflare Pages Functions + D1 for share links and encrypted sync.

```bash
npm install
npm run dev        # http://localhost:3000 (the microphone needs https or localhost)
npm run typecheck  # app + Pages Functions
npm test           # extractor, windowing, codec, crypto and API tests (Node 22+, no extra packages)
npm run build:pages   # static site in out/ for Cloudflare Pages
```

`npm run export` builds it for `/echovault/` on the AURORA EMPIRE site (writes `../../echovault`, which is committed and
listed in `netlify.toml`). Re-run it after app changes. That copy is what the Android app opens
(`apps/webview-apps`, `downloads/echovault.apk`); it has no `/api`, so Share Notes uses `#fragment` links there and sync
is off. The Cloudflare Pages deployment adds D1 sharing and sync: [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md).

## Features

1. **Live recorder & dropzone** (`components/capture`): `MediaRecorder` (Opus/WebM, or MP4/AAC on Safari) with a 1 s
   timeslice, pause/resume/discard, and a real-time Canvas frequency visualiser fed by an `AnalyserNode`. Or drop
   `.mp3`, `.wav`, `.m4a`, `.webm` (also OGG, AAC, FLAC) up to 500 MB.
2. **Local Whisper engine** (`lib/whisper`): `@huggingface/transformers` v4 running
   [`onnx-community/whisper-tiny.en`](https://huggingface.co/onnx-community/whisper-tiny.en) in a Web Worker. The
   library itself is loaded at run time from jsDelivr (pinned to the version in `package.json`, cached by the service
   worker), so no third-party bundle is committed or deployed.
   WebGPU when available (encoder fp16/fp32, decoder q4), otherwise WASM (encoder fp32, decoder q8), with an automatic
   switch to WASM if WebGPU fails at run time. Weights and ONNX Runtime WASM are cached in Cache Storage after a
   one-time download with a progress bar. Audio is decoded and resampled to 16 kHz mono with `OfflineAudioContext`,
   split into ≤ 28 s windows cut at the quietest moment (`lib/audio/windows.ts`), silent windows skipped, and each
   window streams partial text to the UI. Timestamps become click-to-seek lines that follow playback.
3. **Study & action extractor** (`lib/notes`): pure TypeScript, deterministic, instant. TF-scored extractive summary
   with redundancy control and cue phrases ("the important thing…", "in summary…") for takeaways; action items from
   obligation and imperative patterns with owner and due date ("Sarah will send it by Friday"); definitions from
   "X is a…", "X refers to…", "X means…", "…is called X"; flashcards from definitions plus cloze cards from takeaways.
   One-click Markdown (Obsidian/Notion-friendly, with `- [ ]` tasks) and JSON export.
4. **Offline vault & share link**: sessions in IndexedDB (metadata/transcripts in one store, audio blobs in another)
   with instant search over titles, transcripts, keywords and terms. **Share Notes** publishes text-only notes
   (transcript optional, off by default) to D1 at `/notes/<id>/`, with unshare; without the API it falls back to
   localStorage plus a self-contained `#d=` link.
5. **Encrypted sync (optional)**: a sync code links devices; titles, transcripts and notes (never audio) are gzipped and
   AES-GCM encrypted in the browser before reaching `/api/sync`.

## Honest limits

- The study notes are **heuristic, not an LLM**: they pick and tidy sentences that were actually said. They work best on
  lectures and meetings with clear statements; they won't paraphrase or infer.
- `whisper-tiny.en` is English-only and the smallest Whisper. It's fast enough for phones but makes more mistakes on
  noisy audio, accents and jargon. A larger model (`whisper-base.en`, `whisper-small`) is a one-line change in
  `lib/whisper/protocol.ts` at the cost of a bigger download.
- A one-hour recording decodes to ~230 MB of PCM in memory before windowing. Fine on laptops; very long files on
  low-memory phones may fail.
- First-run transcription needs internet (huggingface.co for weights, cdn.jsdelivr.net for transformers.js and ONNX Runtime). After that it
  works offline.
