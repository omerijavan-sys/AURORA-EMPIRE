# Aurora Cinema

In Prime Store at `/cinema/` (website) and `downloads/aurora-cinema.apk` (Android, package `ke.co.primegramx.cinema`).


## Refreshing and sound

- Pulling any page down from its top refreshes it (`src/components/PullToRefresh.tsx`, `src/lib/refresh.ts`). It asks for the lists again and keeps what was typed in a search. On the website it also loads a newer version of Auri if there is one. It does nothing while something plays or a sheet is open.
- Dramas start by themselves with sound (`src/lib/sound.ts`). Where a phone refuses sound, they play silently until the first tap.

## Build the website and the Android app

```sh
KEYSTORE=/path/to/aurora-cinema.p12 KEYSTORE_PASS=... ./build.sh
```

This rebuilds `../../cinema/` and `../../downloads/aurora-cinema.apk`. Sign every update with the same key and raise `VERSION_CODE` in `build.sh`, or phones refuse to install the update. Then update the listing's `data-version`, `data-sha256`, size and "What's new" in `store.html` and run `node scripts/app-pages.mjs`.

`android/` wraps the same app in a WebView with no JavaScript bridge. Its pages are bundled in the APK; artwork, title data and trailers come from the network. `VITE_PUBLIC_URL` (set in `build.sh`) is the address Watch Party invites and sign-in emails point to. `android/icon-source.html` is the icon artwork.

Movies, series and live-entertainment discovery in a tvOS 26 / iOS 26 Liquid Glass style. React + TypeScript + Tailwind CSS v4 + Framer Motion + Lucide + Supabase.

## Run

```bash
npm install
npm run dev
```

With no environment variables the app runs on its built-in catalog: every screen, the AI concierge (local ranking engine), watchlist, collections, progress and the player work. Watch parties sync between tabs on the same device.

## Connect Supabase (live TMDB, accounts, cross-device parties)

1. Create a Supabase project and copy `.env.example` to `.env` with the project URL and anon key (set the same two variables in Netlify).
2. Apply the schema: `supabase db push` (or run `supabase/migrations/*.sql`).
3. Set secrets — the TMDB key never reaches the browser:
   ```bash
   supabase secrets set TMDB_READ_TOKEN=<TMDB v4 read access token>   # or TMDB_API_KEY=<v3 key>
   supabase secrets set ANTHROPIC_API_KEY=<key>                        # optional, enables the AI copilot
   ```
4. Deploy functions: `supabase functions deploy tmdb ai-concierge`
5. In Auth → URL Configuration, add your site URL so magic links return to it.

| Feature | Without Supabase | With Supabase |
|---|---|---|
| Catalog | Built-in curated catalog | Live TMDB via cached `tmdb` edge proxy |
| AI concierge | Local intent parser + ranking | LLM picks grounded in TMDB, then TMDB discover, then local |
| Watchlist / progress / collections | localStorage | Offline-first, synced per user with RLS |
| Watch party | BroadcastChannel (same device) | Supabase Realtime broadcast + presence |

## Live TV

`#live` in the app (`src/pages/LiveTV.tsx`, channel list in `src/lib/live/channels.ts`): channels that their owners stream free on their own official YouTube channels, played in YouTube's own player with `live_stream?channel=`, so it always shows what the channel has live now. If a channel has nothing live, or doesn't allow playing outside YouTube, Auri says so and offers its YouTube live page.

Only add a channel when the broadcaster itself streams it free to everyone. Left out on purpose: Citizen TV, Inooro TV and Ramogi TV (their YouTube live streams are for paying members), unofficial IPTV lists, and sports channels (match rights don't cover free streams).

## Drama section

`#drama` in the app: K-, C-, J- and Thai dramas that play inside Auri from YouTube's official player. Only uploads from official channels (KBS, SBS, MBC, JTBC, tvN, Viki, iQIYI, WeTV, YOUKU, Tencent Video, GMMTV and others) with at least 100,000 subscribers are played. The list is `OFFICIAL` in `supabase/functions/_shared/youtube.ts`.

**YouTube API key.** Turn on "YouTube Data API v3" in Google Cloud and make an API key. Then, for the live site and Android app:

```bash
supabase secrets set YOUTUBE_API_KEY=<key>
supabase functions deploy drama-search
```

Also run `supabase/migrations/20261223000000_auri_drama_search.sql`. It lets everyone share search results; a new key allows only about 100 searches a day. For local work you can put `VITE_YOUTUBE_API_KEY` in `.env` instead.

YouTube has no search without a key. Until one is set, episodes pinned in `dramas.json` play, and the rest say so, with the trailer and links to Viki and iQIYI.

**How episodes are found.** One lookup reads the official channels' own playlists and gives every episode of a drama (`?kind=series`); a second one does the same for English dubs (`?kind=dub`). An episode with no full official upload says so. The trailer never starts by itself, because it would look like the same episode again.

**Voices.** Dramas marked `dub` start in English, and the player has a switch to the original voices. These are the channels' own dubs: YouTube's terms don't allow changing the sound of its videos, so Auri's AI voice is for Internet Archive films only.

**Add a drama.** Copy an entry in `public/dramas.json`, give it a new `id` (small letters, numbers and dashes) and fill in the rest:

| Field | What it is |
|---|---|
| `title`, `originalTitle`, `altTitles` | Names it is uploaded under. `altTitles` is optional |
| `poster`, `backdrop` | A full `https://` image address, a TMDB path like `/abc.jpg`, or `null` for the gradient |
| `country` | `KR`, `CN`, `JP` or `TH` |
| `genres` | Use `Romance`, `Action`, `Comedy` and `Historical` for the rows and filters |
| `youtubeSearchQuery` | `{episode}` becomes the episode number |
| `full`, `dub` | Optional. `true` when every episode was checked and plays in full, and when every episode also has an official English dub |
| `tmdbId` | Optional. The number in the drama's themoviedb.org address, used for the trailer |
| `trending` | Optional. Its place in Trending Now; the first six are in the banner |
| `youtubePlaylistId`, `episodeVideos`, `trailer` | Optional. Official YouTube ids to play without a search, e.g. `"episodeVideos": { "1": "abcdefghijk" }` |

Check the file with `node --test test/auri-drama.test.mjs` from the repository's top folder, then rebuild. To use an API instead of the file, change `loadDramas` in `src/lib/drama/catalog.ts`.

The controls sit around the video, never on it, because YouTube's terms forbid covering its player. YouTube also picks the picture quality itself.

## Micro Drama

`#drama/micro` in the app: a swipe feed of upright dramas of up to three minutes, played by YouTube's own player. `?drama=<videoId>` opens one directly.

- **Categories and searches:** `supabase/functions/_shared/dramaCategories.ts` is the only file to edit. Then build the website and run `supabase functions deploy drama-shorts`.
- **Server:** `supabase/functions/drama-shorts` (also at `/api/drama/shorts` on the website). It uses `YOUTUBE_API_KEY`, checks every video (length, upright, embeddable, public, not live, not spam) and keeps lists in `auri_shorts_cache`.
- **Searches:** YouTube allows about 100 a day per project, shared with `drama-search`. The feed stops at 70 a day. A category's first list refreshes after 6 hours when someone opens it, deeper ones after 48. When the day's searches are gone, kept lists are shown, for up to 28 days.
- **Remove a video or channel:** add its id to the `auri_shorts_blocklist` table. Reports are in `auri_shorts_reports`.
- **Accounts:** likes, My List, history and followed categories are in `auri_shorts_marks`, `auri_shorts_history` and `auri_shorts_follows`; row-level security lets each person reach only their own rows. Only video ids are kept.
- **Layout:** buttons and text sit beside and under the picture, because YouTube's terms don't allow anything on top of its player.

Tables: `supabase/migrations/20261224000000_auri_micro_drama.sql`.

## Movies section

`#movies` in the app. The page only shows films that play in full: `public/streaming.json` (whole films on their owners' own YouTube channels) and `public/classics.json`. New and popular films that are only trailers have their own page, `#movies/trailers`, and a separate list in search results.

Nollywood films are live: `drama-search?kind=nollywood` reads the upload lists of producers' own channels (`NOLLYWOOD` in `supabase/functions/_shared/youtube.ts`) and keeps the answer for two days, so new films appear by themselves. A channel must match by handle or id, name and size. `src/lib/movies/nollywood.ts` turns upload titles into film names, casts and genres. To add a producer, add them to `NOLLYWOOD` and deploy `drama-search`.

Free Classics can be downloaded (`src/lib/movies/downloads.ts`, `#movies/downloads`). Files come from `https://archive.org/cors/…`, the only Archive address other sites may read; it ignores byte ranges, so a download that breaks off starts again. Films are kept in IndexedDB in 8 MB pieces and played from there. `public/sw.js` keeps the website's own files so it opens offline; pages come from the network first, so a new version shows at once. YouTube films can't be saved: its terms forbid it.

`streaming.json` is made by `node scripts/build-streaming.mjs` from the searches in `scripts/streaming-searches.txt`. Each film has to play in Kenya and match TMDB by name plus cast, year or length. Run it again now and then: uploads come and go. Each new search uses about 1% of the day's YouTube allowance, which viewers share.

When someone presses Watch, a listed film starts straight away. For others `src/lib/movies/sourceFinder.ts` looks for a full film in this order:

1. **Internet Archive**, in Auri's own player. Only films in the public domain in the United States: released more than 95 years ago, or on the checked list in `public/classics.json`. A "public domain" label on archive.org is not enough, because many are wrong. Restored, colourised and dubbed versions are skipped.
2. **YouTube**, in its official player. Only uploads from the film channels in `OFFICIAL_MOVIES` (`supabase/functions/_shared/youtube.ts`) that allow embedding, match the title and are the film's full length (at least 40 minutes).
3. **The official trailer**, with links to Tubi, Pluto TV, YouTube, Netflix and Prime Video. The links open inside the Android app, and in a new tab on the website.

**Keys.** Both are Supabase secrets, so they never reach the app:

```bash
supabase secrets set TMDB_API_KEY=<key> YOUTUBE_API_KEY=<key>
supabase functions deploy drama-search
```

For local work use `VITE_TMDB_API_KEY` and `VITE_YOUTUBE_API_KEY` in `.env`. Without keys the app shows its built-in titles, Free Classics still play, and a note appears in the browser console.

**Add a film.** To pin a free, official YouTube upload, add it to `public/free-movies.json` under its TMDB number: `"movie:1398": { "youtube": "Q3hBLv-HLEc" }`. To add a public-domain film, add `Title|year` to `CHECKED` in `scripts/build-classics.mjs` once you have confirmed its copyright has ended, then run `node scripts/build-classics.mjs`.

Check with `node --test test/auri-movies.test.mjs` from the repository's top folder, then rebuild.

TMDB attribution is in the footer as required by TMDB's terms.

### AI voice dubbing

In Auri's own player, "AI voice" speaks a video in any of 15 languages and shows the words. It works in two ways:

- **Films with subtitles** (Internet Archive): `film-dub` translates the subtitles with AI, a part at a time, and saves them so each film is translated once per language.
- **Videos without subtitles on the device** (a downloaded film, or **Downloads > Open video**): `src/lib/movies/interpreter.ts` plays a silent second copy at three times the speed, and `voice-translate` writes down what is said, in whatever language, and translates it. Neither the sound nor the words are stored.

The viewer's own device speaks the lines in time with the picture, and the video's sound drops while it does. Languages the device has no voice for are shown as subtitles only.

```bash
supabase functions deploy film-dub
supabase functions deploy voice-translate --no-verify-jwt
```

Run `supabase/migrations/20261223130000_auri_film_dub.sql` and `20261225000000_auri_voice.sql` first. Translation uses `ANTHROPIC_API_KEY`, then `GEMINI_API_KEY`, then `GROQ_API_KEY`: whichever are set, moving on when one is out of credit or busy. Listening uses Groq's Whisper (`GROQ_API_KEY`), then Gemini (`GEMINI_API_KEY`). `PER_DAY` in each function limits what it can spend. The Android app speaks through `AuriVoice` in `MainActivity.java`, so it needs a new build.

### Picture enhancement

"Picture" in Auri's own player sharpens, brightens or cleans up the video while it plays (`src/lib/movies/looks.ts`). Sharpening switches itself off on devices that drop frames.

Neither feature is offered on YouTube videos: its terms forbid altering the player, and saving or changing the sound.
