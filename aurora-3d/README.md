# AURORA EMPIRE — 3D creative experience

An interactive, dark-mode 3D showcase: a morphing particle nebula, an iridescent hero core,
a sculptural torus-knot, floating glass cards on a depth path, and a minimal HUD.

**Stack:** React 18 + TypeScript + Vite + Three.js via `@react-three/fiber` v8.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm run build      # typecheck + production build into dist/
npm run preview    # serve the production build
```

Requires Node 18+. `base` is `./`, so `dist/` can be hosted from any folder.

### Publish at `/experience`

The live copy is served from `../experience/` (committed build output). To update it:

```bash
npx vite build --base=/experience/ --outDir ../experience --emptyOutDir
```

## Controls

| Input | Action |
| --- | --- |
| Mouse wheel / trackpad | next / previous chapter (one flick = one step) |
| Touch swipe | next / previous chapter |
| `↓ → PageDown Space` / `↑ ← PageUp` | next / previous |
| `Home` / `End` | jump to start / end |
| Click a card | bring it to the front (links work once a card is in focus) |
| Bottom-left **WHAT ARE YOU LOOKING FOR?** | scrollable index of all 23 cards by section, plus **VIEW FULL REEL** auto-tour |
| Top-right pills | **SOUND** (ambient drone, off by default), **MOTION**, **ENTER**, **CONTACT** |
| Click the glowing core | pulse it |

## Structure

```
src/
  data/auroraChapters.ts        chapters, copy, palettes and per-step scene presets
  components/
    AuroraCanvas.tsx            particle nebula, hero core, torus-knot, rings, camera rig, lights
    FloatingCardsStage.tsx      hero copy + 3D glass cards (pointer tilt, depth path)
    HudOverlay.tsx              top pills, bottom-left selector, progress, contact trigger
    ContactDrawer.tsx           inquiry drawer (focus-trapped dialog)
    NebulaBackdrop.tsx          CSS aurora gradients that follow the active palette
  state/stage.ts                shared damped store + the single animation loop
  hooks/useStageControls.ts     wheel / touch / keyboard / pointer input
  lib/                          damp math, particle formations, WebGL probe, ambient audio
  styles.css
```

## Content

All copy lives in `src/data/auroraChapters.ts` and mirrors auroraprime.co.ke: the company, Primegram X,
Prime Store, every app page (versions, sizes, requirements, live links), the founder bio and stats,
plus extra cards for the wider ecosystem, install/support, privacy and contact. Add or reorder cards
there; the wheel, selector and progress counter adapt automatically.

## How it works

- Cards sit on a vertical wheel (`STEP_ANGLE` in `FloatingCardsStage.tsx`): the next card waits
  above and falls down a circular arc into focus; passed cards keep orbiting down. The camera
  spirals around the scene while sinking, so the 3D backdrop flows the same way.

- `stage.target` is the integer step (0 = hero, 1–6 = chapters). `stage.current` chases it with
  exponential damping, and the camera, cards and 3D scene all derive from `stage.current`, so
  everything moves together and feels weightless.
- Particles hold two position buffers and morph between a formation per step
  (galaxy → ribbons → terrain → shell → helix → torus → knot). If you navigate mid-morph the
  current positions are baked on the CPU so nothing pops.
- Cards are DOM elements in CSS 3D space; transforms are written directly each frame (no React
  re-render). Pointer movement tilts the active card.

## Accessibility and resilience

- `prefers-reduced-motion` starts with motion **off** (no bobbing, tilt or CSS animation;
  transitions snap). The MOTION pill toggles it at any time.
- If WebGL is unavailable, or the scene throws, a CSS-only orb replaces the canvas. A lost
  WebGL context swaps in the fallback and restores itself when the context returns.
- Keyboard reachable everywhere; the chapter is announced through an `aria-live` region; the
  contact drawer traps focus and closes with `Esc`.

## Notes

- The contact form has no backend: it opens a pre-filled email to `support@primegramx.co.ke`
  in the visitor's mail app (change `BRAND.contactEmail` in `auroraChapters.ts`).
- Fonts use a system stack with `Space Grotesk` first. Add a `@font-face` for it in
  `styles.css` if you want it guaranteed.
- Chapter copy is in `auroraChapters.ts`; edit it freely.
