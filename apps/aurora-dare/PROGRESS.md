# AURORA DARE: progress

Started Mon 30 Nov 2026, 22:59 Nairobi time.

**Status: every feature in the brief is built.** What is still switched off or untested on real devices is listed in `DONE.md`.

## Plan

| # | Step | Status |
|---|------|--------|
| 1 | Setup: project, theme, sound, PWA | done |
| 2 | Add players | done |
| 3 | Spin the bottle | done |
| 4 | Truth or Dare engine: 235 truths, 255 dares, 3 levels | done |
| 5 | Dare Cam: 15 second video with watermark | done |
| 6 | Punishment wheel | done |
| 7 | Vote and scoreboard | done |
| 8 | Party room codes | done, tested against a stand-in server |
| 9 | Daily dare drop | done |
| 10 | Leaderboard and badges | done on the phone; Kenya board built but switched off |
| 11 | DONE.md, HOW_TO_GO_VIRAL.md, final checks | done |

## Log

Times are Nairobi time, rounded. Work moved faster than the half-hour updates asked for.

- 22:59 Plan written.
- 23:05 Setup, game rules, cards, filter, rooms logic, storage, sound.
- 23:12 Add players, 3D bottle, effects, share sheets.
- 23:20 Cards, Dare Cam, punishment wheel, scoreboard parts.
- 23:25 Party rooms tested with four simulated phones.
- 23:30 Daily drop, offline play, load speed (usable in about 1.8 s on simulated 3G).
- 23:31 Kenya board prepared, switched off.
- 23:36 Fresh install and `npm run dev` play-through: five players, spin, record, vote, wheel.
- 23:39 Polish: 45 more dares, 24 more truths, card flip with sound, boom on Extreme, play link on videos.
- 23:39 Fixed: build and `npm start` broke in folders with spaces in the name, and would on Windows.
- 23:47 Party rooms now send about a fifth as many messages, and a reloaded host finds friends at once.
- 00:13 Fixed crackling on loud sounds, wheel forfeit button off-screen on small phones, long names breaking mid-word. Demo video recorded.
- Final: 39 checks pass, build clean.

## Decisions taken without asking

- **Stack:** Next.js 16 (static export), TypeScript, Tailwind CSS 3.4, PWA.
- **No 3D library.** The bottle is a 3D shape drawn on a canvas by the game's own code, so the first load stays small.
- **No sound files.** Every sound (drumroll, ticks, crash, buzzer) is made in the browser.
- **Players may be 16,** so no card is meant to be sexual, dangerous, illegal, or about alcohol or drugs.
- **Dares from the brief that were changed for safety**
  - "Let the group check your gallery" became "show one photo *you* choose": nobody browses someone's phone.
  - "Text your ex" became "text a friend you have not spoken to in a while".
  - Money and effort forfeits offer a free or gentler choice.
- **No invented leaderboard people.** Boards show real games only.
- **Party rooms** send live messages and store nothing in a database.
