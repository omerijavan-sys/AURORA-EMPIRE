# AuraTunes — Step 1: Frontend foundation

Music streaming, AI-track showcase and beat-licensing UI. Next.js (App Router) + TypeScript + Tailwind CSS v4 + Lucide.
No backend, auth or payments yet: all data is mocked and "unlock" / "Drop Aura" are UI-only.

```bash
npm install
npm run dev     # http://localhost:3000
```

## Publish to Prime Store

Web only:

```bash
npm run export   # static build into ../../auratunes, served at /auratunes/
```

Web and Android (`com.primegramx.auratunes`):

```bash
KEYSTORE=/path/to/auratunes-release.p12 KEYSTORE_PASS=... ./build.sh
```

This rebuilds `../../auratunes` and writes the signed, offline `../../downloads/auratunes.apk`. The APK wraps a second
static export (no base path) in a WebView (`android-webview/`) that serves the files from the APK's assets.
Needs `aapt apksigner zipalign dalvik-exchange android-sdk-platform-23` (Ubuntu packages) and a JDK.

Sign every update with the same key, or phones will refuse to install it over the old version. Keep the key and its
password private and out of this repository. For each release raise `VERSION_CODE` in `build.sh`, then update
`data-version`, `data-sha256` and the size in the `auratunes` listing in `store.html`, and run
`node scripts/app-pages.mjs` and `node --test test/*.test.*` from the repository root.

## Structure

```
src/
  app/                    routes: / (Discover), /trending, /ai-drops, /library, /upload
    globals.css           design tokens, Liquid Glass utilities (glass, glass-strong, btn-gold, aura-gradient…)
  components/
    providers.tsx         PlayerContext (playback, unlocks) + BrowseContext (search, genre, saved)
    shell/                AppShell, Sidebar (desktop), MobileDock, TopBar (search + genre pills), Logo
    discover/             FeaturedHero, TrackCard, TrackGrid
    player/               PlayerBar, DropAuraButton, UnlockButton
    ui/                   CoverArt (procedural), Waveform, Slider, Equalizer
  lib/
    tracks.ts             mock catalogue + types
    audio-engine.ts       Web Audio demo synth with a real, seekable timeline
    waveform.ts, format.ts
```

## Audio

There are no audio files yet. `AuraEngine` plays a genre-flavoured beat at each track's BPM and key through the
Web Audio API, and exposes `play / pause / seek / setVolume / position` like a real player.
The progress value is published through `useSyncExternalStore`, so only the scrubber and waveform re-render ~30×/s.
When real files arrive, swap the voices in `audio-engine.ts` for an `<audio>`/HLS source and keep the same API.

Shortcuts: `Space` play/pause, `/` focus search, arrow keys on any slider or waveform.
