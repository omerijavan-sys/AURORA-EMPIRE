# AuraTunes — Step 1: Frontend foundation

Music streaming, AI-track showcase and beat-licensing UI. Next.js (App Router) + TypeScript + Tailwind CSS v4 + Lucide.
No backend, auth or payments yet: all data is mocked and "unlock" / "Drop Aura" are UI-only.

```bash
npm install
npm run dev     # http://localhost:3000
```

## Publish to Prime Store

```bash
npm run export   # static build into ../../auratunes, served at /auratunes/
```

The listing is the `auratunes` entry in `store.html`. After editing it, run `node scripts/app-pages.mjs` from the repository root.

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
