# BlockTown Stories

Type an idea, get a 9:16 blocky story video about it: Groq writes and directs it, Edge TTS narrates it,
Three.js renders it in your browser with one-word captions, and you download a 1080x1920 video. No paid services.

## Set up

1. Install [Node.js](https://nodejs.org) 22 or newer.
2. Get a free Groq key at <https://console.groq.com/keys>.
3. In this folder:

   ```bash
   npm install
   cp .env.example .env    # then put your key after GROQ_API_KEY=
   npm run dev
   ```

4. Open <http://localhost:5173> in Chrome or Edge.

On Windows use `copy .env.example .env`. To run the built version instead: `npm run build`, then `npm start`, and open
<http://localhost:8787>.

Groq retires models from time to time. When this was built, both Llama models answered "model not found", so the
`gpt-oss` models did the writing and directing. Set `GROQ_MODEL` in `.env` to choose another.

## Use it

- **Idea mode:** type an idea and press **Generate Video**, or press **Generate Script** first, edit the text, then generate.
- **Paste script:** paste your own story; nothing is rewritten.
- **Preview only** plays the story without recording.
- **Generate Video** draws every frame in turn and writes it at its exact time, so the file never stutters. A slow
  device takes longer; the page shows the time left. **Fast** render quality is quicker.
- **Shot list** (also printed in the console) names every shot with its length and checks it against the editing rules.
- Browsers without WebCodecs film the canvas in real time instead: keep the tab visible.

The download is MP4 where the browser can encode it (recent Chrome and Edge), otherwise WebM. To convert WebM:

```bash
ffmpeg -i blocktown-story.webm -c:v libx264 -crf 18 -c:a aac story.mp4
```

## When a service is down

| Problem | What happens |
| --- | --- |
| No Groq key, or Groq unreachable | Paste mode still works; a simple built-in director picks the shots. Idea mode needs Groq. |
| Groq returns broken JSON | It is repaired, then retried once, then the built-in director is used. |
| A Groq model fails | The next is tried: `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`. |
| Edge TTS unreachable | The video is silent, with captions timed by word length. |

The app always shows a warning when it falls back. Edge TTS is an unofficial free endpoint and can change without notice.

## Privacy and hosting

The Groq key stays in `.env` on the server; the browser only calls `/api/script`, `/api/direct` and `/api/tts`.
The server listens on this computer only. Do not set `HOST=0.0.0.0` on a public machine without adding a login:
anyone who can reach it can use your Groq quota.

## Website and Android app

`./build-web.sh` builds the page into `../../blocktown/` and the server into `../../lib/blocktown.js`, which
`api/blocktown.js` runs at `/api/blocktown`. Set `GROQ_API_KEY` in the hosting project's environment variables and
redeploy. The website limits how often one visitor can write, direct and voice, but the limit is per server instance:
anyone can use the page, so watch your Groq usage.

The Android app is the shared wrapper in `../webview-apps` (entry `blocktown`), which opens
`https://auroraprime.co.ke/blocktown/`, so web updates reach phones without a new APK.

## How a film is cut

Groq gives every scene a `shotType`, `cameraMove`, `focusCharacter`, `secondaryCharacter`, `duration` and `transition`.
The editor treats these as wishes and enforces the rules: no shot over 3 seconds, no type twice running, side tracking
under 30% of the time, and at least 20% of shots about the city, the crowd or other people. A changing number gets its
own shot, then a reaction. Every wide shot has at least 20 townsfolk in the picture. Every film opens on the town from above.

## Layout

| Folder | What is in it |
| --- | --- |
| `server/` | Express routes, Groq writer and director, Edge TTS |
| `shared/` | Shot list schema and repair, built-in director, word timing |
| `src/engine/` | Three.js worlds, people, creatures, actions, props and captions. `blocking.ts` plans who walks where, `cinema.ts` cuts the scenes into shots, `lens.ts` places the camera for each of the 18 shot types, `traffic.ts` moves the crowd and cars |
| `src/player.ts`, `src/export.ts`, `src/sound.ts` | Preview, frame-by-frame video file, and the voice with ticks and whooshes |
| `src/ui/` | The editor |

Behind a company proxy, set `HTTPS_PROXY` and `NODE_USE_ENV_PROXY=1` before starting.

## Tests

```bash
npm run typecheck
npm test                        # schema repair, Groq fallback, timing, API
npm run build && npm run test:e2e   # records a video in Chromium (needs Playwright and ffmpeg)
```

`LIVE=1 npm run test:e2e` uses the real Groq and Edge services.

To look at the graphics without recording, draw moments of a story, or check that the camera never jumps inside a shot:

```bash
node tests/frames.mjs tests/scene/town-monster.json frames.png 18
node tests/frames.mjs tests/scene/tour.json frames.png cuts    # one picture per shot
node tests/frames.mjs tests/scene/tour.json - list             # the shot list and its checks
node tests/frames.mjs tests/scene/town-monster.json - smooth
```

`tests/scene/creatures.json` shows every creature. `tour.json` visits the market, rich area and park.
