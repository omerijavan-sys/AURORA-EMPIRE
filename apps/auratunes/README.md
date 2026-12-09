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

## Backend and sign-in (step 2)

AuraTunes signs in with Primegram, like Aurora AI: the app makes a secret, sends Primegram only its hash, and trades
the one-time code Primegram sends back (with the secret) for an AuraTunes key. The key opens nothing but AuraTunes'
own database functions. On the web the answer arrives at `https://aurora-empire.vercel.app/auratunes/#signin&…`
(a sign-in started on another copy of the site moves there first); in the Android app at `auratunes://signin?…`,
which `MainActivity` hands to the page.

With the backend on:

- the catalogue comes from the server, and the built-in six tracks are used when it can't be reached;
- **Sign in** sits in the top bar; signed in, the avatar opens a menu with Sign out;
- My Library is kept on the account (anything saved on the device moves there when you sign in);
- plays by signed-in people are counted on the server.

Signed out, or with the backend off, everything works on the device as in step 1 (hearts are now remembered in the
browser). Unlocks and Drop Aura are still only on the device: they arrive with the payments step.

The server side is in `../../backend` (migration, Primegram patch, database test); see its README.

### Going live

The backend is **off** until Primegram's side is applied (see `../../backend/README.md`). Then:

```bash
NEXT_PUBLIC_AURATUNES_BACKEND=1 KEYSTORE=/path/to/auratunes-release.p12 KEYSTORE_PASS=... ./build.sh
```

Raise `VERSION_CODE` and `VERSION_NAME` in `build.sh` first. The new APK asks for internet access, so update the
AuraTunes listing in `store.html` too: the hash, version and size, and the Privacy section (it now signs in with
Primegram and keeps the library and plays on the account).

### Tests

```bash
npm run test:backend   # builds with the backend on, then the browser test against a pretend Primegram
```

## Structure

```
src/
  app/                    routes: / (Discover), /trending, /ai-drops, /library, /upload
    globals.css           design tokens, Liquid Glass utilities (glass, glass-strong, btn-gold, aura-gradient…)
  components/
    data.tsx              DataProvider: catalogue, signed-in account, My Library, play counts
    providers.tsx         PlayerContext (playback, unlocks) + BrowseContext (search, genre)
    views.tsx             the pages' content (Discover, Trending, AI Drops, My Library)
    shell/                AppShell, Sidebar (desktop), MobileDock, TopBar (search + genre pills), AccountButton, Notice, Logo
    discover/             FeaturedHero, TrackCard, TrackGrid
    player/               PlayerBar, DropAuraButton, UnlockButton
    ui/                   CoverArt (procedural), Waveform, Slider, Equalizer
  lib/
    tracks.ts             built-in catalogue + types
    backend.ts            calls to Primegram's database, the backend switch, checking server tracks
    account.ts            Sign in with Primegram, the key and the device's library
    audio-engine.ts       Web Audio demo synth with a real, seekable timeline
    waveform.ts, format.ts
```

## Audio

There are no audio files yet. `AuraEngine` plays a genre-flavoured beat at each track's BPM and key through the
Web Audio API, and exposes `play / pause / seek / setVolume / position` like a real player.
The progress value is published through `useSyncExternalStore`, so only the scrubber and waveform re-render ~30×/s.
When real files arrive, swap the voices in `audio-engine.ts` for an `<audio>`/HLS source and keep the same API.

Shortcuts: `Space` play/pause, `/` focus search, arrow keys on any slider or waveform.
