# BlockTown Stories

Type an idea, get a 9:16 blocky comedy skit about it: Groq writes the dialogue and directs it, Edge TTS gives every
character a voice, Three.js plays it in your browser with captions, and you download a video. People sign in with their
Primegram account (Google or email); 2 videos a day are free, plans are paid with M-Pesa or card.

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
5. Sign in. Google only returns to auroraprime.co.ke, so use email on your own computer.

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
- **One-off Viral** writes a single story. **Paste whole script** takes your own, up to 700 words (about four
  minutes): one `Name: line` per row is played as it is; a story in prose can be turned into dialogue, or read by one
  narrator. Headings, bold marks, emoji and [stage directions] are left out; the words stay as they are.
- The settings are one line each; a tap opens the list. **Who reads it**: either every character has a voice of their own, or **one narrator** reads the whole script. There are
  16 narrators, with Kenyan English and Swahili among them. ▶ plays a sample of each; the two
  "Viral storyteller" voices are the closest to the reference video; the samples are files
  (`public/voices`, made by `npm run voices`), so listening costs nothing and is not a video.
- The words of a script are folded away. **Show and edit the words** opens them, **Hide the words** folds them again.
- **A told story is acted out.** Text without `Name: words` lines is cut into one moment per event, and every moment shows
  who does what, to whom, with which thing, where and in what weather: rain, storm, snow, night and sunset included. What the
  town has no model of (a rocket, a volcano) pops up as a picture while it is said. The AI director reads the story in any
  language and says who does what; it never changes the words. Without it, a built-in reader does the same for English.
- **Edit the lines** before you make the video: the words, who says them, the action, the prop, the place, the shot, and
  where the rule strikes. The **Script check** below them says what is wrong and in which line. A script that fails is not
  filmed unless you press "Make it anyway". With one narrator there are no such checks.
- The **series page** lists the episodes with a picture and title each, and has **Continue Series**. Series and the
  script you are working on are saved in this browser (localStorage); clearing the browser's data deletes them.
- **Generate Video** makes the video and plays it. **Export video** saves exactly that video as a file; pressed first, it
  does both in one go. The file is 1080x1920 at 30 frames a second, or 720p, which is faster. You can use the rest of the app, another tab or another app meanwhile. Download and Share appear when it is done.

### Signing in and opening quickly

Google may only send people back to addresses under `/ai/` (the redirect list of the accounts project), so `signin.js` sends them to
`/ai/signin/`: one small page with everything in it that does not load Aurora AI (source: `apps/aurora-ai/public/signin/`). It trades
Google's answer for the key and goes back to the page that asked, or to the Android app.

After signing in the interface comes first (about 40 KB). The 3D engine arrives behind it, and the town is built when a video is made;
until then `public/poster.webp` is shown. Coming back from Google the
interface opens at once and `src/arrive.ts` finishes the sign-in behind it; the account is asked for before the big 3D files are fetched.

On a computer with a graphics card the file is made while the preview plays (`src/ahead.ts`), so Export finds it ready. Without one
(`src/graphics.ts`) drawing is five to ten times slower and the export bar says which browser setting to turn on.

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
| A script breaks the rules (see below) | Only the wrong lines are sent back, up to three times. What is still wrong is cut or mended. |
| Edge TTS fails | It is tried again, then with a second voice. If that fails too, the app says so and offers to try again or go on without a voice. |

The app always shows a warning when it falls back. Edge TTS is an unofficial free endpoint and can change without notice.

## Privacy and hosting

The Groq key stays in `.env` on the server; the browser only calls `/api/episode`, `/api/script`, `/api/direct` and `/api/tts`.
The server listens on this computer only. Every route except `/api/health` needs a signed-in person.

## Website and Android app

`./build-web.sh` builds the page into `../../blocktown/` and the server into `../../lib/blocktown.js`, which
`api/blocktown.js` runs at `/api/blocktown`. Set `GROQ_API_KEY` in the hosting project's environment variables and
redeploy. A story takes 3 to 6 requests spread over three models, and the free
plan allowed 100 requests a day for each model when this was written, so about 30 stories a day.

The Android app is the shared wrapper in `../webview-apps` (entry `blocktown`), which opens
`https://auroraprime.co.ke/blocktown/`, so web updates reach phones without a new APK.

## Accounts, limits and payments

`shared/plans.ts` is the price list people see; the tables `video_plans` and `video_plan_limits` decide what is charged and allowed.

| | Free | Creator, KES 299 a week or 799 a month | Studio, KES 1,499 a month | Admin |
| --- | --- | --- | --- | --- |
| Videos a day (from midnight in Nairobi) | 2 | 30 | 100 | no limit |
| File | 720p, small watermark | 1080p | 1080p | 1080p |
| Series | Part 1 | all parts | all parts | all parts |
| Places | 6 | 10 | 10 | 10 |

- `server/access.ts` stands before every route. It asks the `video-app` function (`../../backend/functions/video-app`) who
  is asking and whether they may. If that function cannot be reached, nothing is made.
- A video counts when its voice is made (`/api/tts`). The same words on the same day are the same video. If the voice
  fails, the server gives the video back; if the export fails, the page reports it and gets it back, at most twice a day.
- A preview without the voice is free.
- The film is drawn in the browser, so the size and the watermark are applied there. Somebody who can rewrite the page's
  program could leave them out; the number of videos, the voices, the scripts and the series are decided by the server.
- Paystack's checkout page takes the money. Only `video-app` turns a plan on, after checking the webhook's signature and
  asking Paystack. M-Pesa pays for one week or month; cards renew by themselves.
- `/blocktown/admin` is for people with Primegram's role `admin`, or whose confirmed address is in `ADMIN_EMAILS`.

## How a story is written

`server/writer.ts` asks for two skits and keeps the better one, has the lines repaired that break a rule, then asks a
director what we see on every line: action, prop, emotion, reaction and shot. `shared/play.ts` is the checker:

- A hook in the first line that shows the rule at once. The rule strikes at least 3 times, bigger each time.
- At least 70% of the words are said by characters, and nobody on screen is silent for 10 seconds.
- At most 10 words a line, 28 to 46 seconds in all (the writer aims for 35 to 45), and the last line is a new question.
- No abstract words, sums or "a jam of menus". `shared/words.ts` holds the lists.
- Every thing that is named is one we can draw, and it is in the scene that names it.

`shared/things.ts` lists the things and what people can do with each: hold, throw, catch, eat, open, ride, wear, drop, give,
take. It also lists what a rule can do to somebody: a longer nose, a bigger head, growing, shrinking, hair, floating,
turning green, freezing, glowing, a shadow with its own mind, a thought bubble, a growing monster or a growing thing.
To add a thing, add it there and its model in `src/engine/things.ts`.

## How a film is cut

In a dialogue whoever talks is on camera, what is named is in the picture, and then we see what the other one makes of it.
Everybody has a place and keeps it while talking. The camera steps back until it is clear of every body, thing and wall,
and the last 1.5 seconds hold the hero and the rival with "Part 2?". The rest of this section is about stories in prose.


Groq gives every scene a `shotType`, `cameraMove`, `focusCharacter`, `secondaryCharacter`, `duration` and `transition`.
The editor treats these as wishes and enforces the rules: no shot over 3 seconds, no type twice running, side tracking
under 30% of the time, and at least 20% of shots about the city, the crowd or other people. A changing number gets its
own shot, then a reaction. Every wide shot has at least 20 townsfolk in the picture. Every film opens on the town from above.

## Layout

| Folder | What is in it |
| --- | --- |
| `server/` | Express routes, Groq writer and director, Edge TTS |
| `shared/` | Dialogue format and checker, things and effects, shot list schema and repair, built-in director, word timing |
| `shared/tell.ts`, `shared/pictures.ts` | A told story: moments, who does what, the director's prompt and how its answer is read; pictures for what has no model |
| `src/engine/` | Three.js worlds, people, creatures, actions, props and captions. `blocking.ts` plans who stands where, `stage.ts` finds everybody a way there that crosses nobody, `cinema.ts` cuts the scenes into shots, `talk.ts` does both for a dialogue, `handling.ts` moves the props, `lens.ts` places the camera for each of the 18 shot types, `traffic.ts` moves the crowd and cars |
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
npm run test:e2e                    # writing, editing and checking Part 1, Part 2 and an export in Chromium (needs Playwright and ffmpeg)
node tests/opening.mjs              # the sign-in page when things go wrong, and how fast the app opens, on a slow phone (after building the website version)
node tests/narrator.mjs             # one narrator, listening to voices, a whole script, folding the words, Generate and Export
xvfb-run -a node tests/hidden.mjs   # 30 seconds in another tab during an export (needs Chrome and Xvfb)
PART=frozen node tests/background.mjs     # the app is frozen for a while, as phones do
PART=reclaimed node tests/background.mjs  # the encoder and the graphics are taken away
PART=repeat node tests/background.mjs     # three exports in a row
```

`LIVE=1 npm run test:e2e` uses the real Groq and Edge services.

To look at the graphics without recording, draw moments of a story, or check that neither the camera nor a hand jumps inside a shot:

```bash
node tests/frames.mjs tests/scene/town-monster.json frames.png 18
node tests/frames.mjs tests/scene/tour.json frames.png cuts    # one picture per shot
node tests/frames.mjs tests/scene/tour.json - list             # the shot list and its checks
node tests/frames.mjs tests/scene/town-monster.json - smooth
node tests/frames.mjs tests/scene/tour.json - audit            # people in each other, captions on faces, jumps, clones, a named thing that is not in the picture, a lens inside something
node tests/frames.mjs tests/scene/dialogue.json frames.png cuts # a dialogue
```

`tests/scene/creatures.json` shows every creature. `tour.json` visits the market, rich area and park.
