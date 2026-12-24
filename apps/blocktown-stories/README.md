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
`qwen` and `gpt-oss` models did the writing and directing. Set `GROQ_MODEL` in `.env` to choose another.

## Use it

- **New Series** starts a story that goes on: a hero, one rule for the town, and the regulars (Grandma Pearl, Jax who
  mews, bald Mr. Shine, Mia, and Grumble the monster). The idea bank suggests a premise and never repeats its last 10.
- **Next Episode** writes the next part from what the series remembers: what happened, what changed, who feels what
  about whom, numbers that carry over, and the cliffhanger. Each part has a new district, one new character, one
  returning character, and ends on a new question.
- **One-off Viral** writes a single story. **Paste script** uses your own words unchanged.
- The **series page** lists the episodes with a picture and title each, and has **Continue Series**. Series and the
  script you are working on are saved in this browser (localStorage); clearing the browser's data deletes them.
- **Export** makes the video file: 1080x1920 at 30 frames a second, or 720p, which is faster. The preview need not play.
  You can use the rest of the app, another tab or another app meanwhile. Download and Share appear when it is done.

### How the export works

Frame n is drawn for the time n / 30, never for the time on a clock, in a Web Worker on a canvas nobody sees
(`OffscreenCanvas`), and encoded with WebCodecs to H.264. The voice, effects and music are mixed first with
`OfflineAudioContext`. So a slow or hidden device takes longer, but the file is the same. If the system takes away the
video encoder or the graphics memory, the last 2 seconds are drawn again and it goes on. The finished file is checked
for its length and sound before it is offered.

- Without WebCodecs or an offscreen canvas the page draws the frames itself in short steps; without WebCodecs at all it
  records the screen in real time as a last resort, and says so.
- Android may freeze and iOS does suspend apps in the background. The export then waits and goes on from the same frame
  when you come back. If the system closes the page altogether, the export has to be started again.
- The file is MP4 (H.264 and AAC). The last resort may give WebM, which `ffmpeg -i story.webm story.mp4` converts.

## When a service is down

| Problem | What happens |
| --- | --- |
| No Groq key, or Groq unreachable | Paste mode still works; a simple built-in director picks the shots. Idea mode needs Groq. |
| Groq returns broken JSON | It is repaired, then retried once, then the built-in director is used. |
| A Groq model fails | The next is tried: `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`. Episodes start with Qwen, which wrote the best stories in tests. |
| An episode breaks the rules (no cliffhanger, no returning character, ...) | It is sent back with the mistakes, up to twice, then mended. |
| Edge TTS fails | It is tried again, then with a second voice. If that fails too, the app says so and offers to try again or go on without a voice. |

The app always shows a warning when it falls back. Edge TTS is an unofficial free endpoint and can change without notice.

## Privacy and hosting

The Groq key stays in `.env` on the server; the browser only calls `/api/episode`, `/api/script`, `/api/direct` and `/api/tts`.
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
| `src/engine/` | Three.js worlds, people, creatures, actions, props and captions. `blocking.ts` plans who stands where, `stage.ts` finds everybody a way there that crosses nobody, `cinema.ts` cuts the scenes into shots, `lens.ts` places the camera for each of the 18 shot types, `traffic.ts` moves the crowd and cars |
| `shared/series.ts`, `shared/ideas.ts` | The series memory, the rules every episode is checked against, and the idea bank |
| `src/export/` | `film.ts` draws and encodes, `film.worker.ts` runs it in a worker, `index.ts` starts it and keeps the device awake, `live.ts` is the last resort |
| `src/player.ts`, `src/sound.ts` | Preview, and the voice mixed with ticks, whooshes and music |
| `src/ui/` | The editor |

Behind a company proxy, set `HTTPS_PROXY` and `NODE_USE_ENV_PROXY=1` before starting.

## Tests

```bash
npm run typecheck
npm test                            # series memory, schema repair, Groq fallback, timing, API
npm run build
npm run test:e2e                    # Part 1, Part 2 and an export in Chromium (needs Playwright and ffmpeg)
xvfb-run -a node tests/hidden.mjs   # 30 seconds in another tab during an export (needs Chrome and Xvfb)
PART=frozen node tests/background.mjs     # the app is frozen for a while, as phones do
PART=reclaimed node tests/background.mjs  # the encoder and the graphics are taken away
PART=repeat node tests/background.mjs     # three exports in a row
```

`LIVE=1 npm run test:e2e` uses the real Groq and Edge services.

To look at the graphics without recording, draw moments of a story, or check that the camera never jumps inside a shot:

```bash
node tests/frames.mjs tests/scene/town-monster.json frames.png 18
node tests/frames.mjs tests/scene/tour.json frames.png cuts    # one picture per shot
node tests/frames.mjs tests/scene/tour.json - list             # the shot list and its checks
node tests/frames.mjs tests/scene/town-monster.json - smooth
node tests/frames.mjs tests/scene/tour.json - audit            # people in each other, captions on faces, jumps, clones
```

`tests/scene/creatures.json` shows every creature. `tour.json` visits the market, rich area and park.
