# AURORA DARE: done

Every feature in your brief is built. It is **not online yet**: it runs on your computer.

## Run it

You need Node 20.9 or newer. In this folder:

```bash
npm install      # once, needs internet
npm run dev
```

Open **http://localhost:3000**.

**Ten-second test:** tap **I'm 16 or older**, then **Play now**. Type `Brian, Akinyi, Mo, Wanjiku, Otieno`, tap **Add**, **Let's spin**, **Spin**. Turn your volume up.

For the faster version people will actually get:

```bash
npm run build
npm start
```

## Phones

| How you open it | Spin, cards, wheel | Camera | Friends join by code |
|---|---|---|---|
| `localhost` on your computer | yes | yes, computer camera | yes, if they open the Network address below and type the code (not tested with real phones) |
| The "Network" address `npm run dev` prints, on the same Wi-Fi | yes | **no** (phones only allow cameras on https) | should work if the phones have internet (not tested with real phones) |
| Online, on an https address | yes | yes | yes |

So to really play it at a party, put it online. Say **"deploy"** and I'll put it on Netlify. Once it has a public address, every recorded video also prints **Play: your-address** under the hashtag.

## What you asked for

| Feature | What's in it |
|---|---|
| Spin the bottle | 3D bottle, drumroll, ticks that slow down, crash, screen shake, flash, confetti. 2 to 14 players, added in one line with commas. |
| Truth or Dare | **235 truths and 255 dares** in Sheng and English, in Chill, Spicy and Extreme. No card repeats until its pile runs out. |
| Unlocks | Spicy after one share. Extreme after 3 friends join your room. |
| Dare Cam | 3-2-1 countdown, 15 seconds, watermark, name and dare printed on the video. Share, download, record again. The phone's share sheet is where you pick TikTok or WhatsApp. |
| Punishment wheel | 10 pieces drawn from 14 forfeits, loud clacks, slow finish. |
| Vote and scores | PASS or FAIL; FAIL spins the wheel. Bravest, Coward and Refused most. |
| Party mode | `DARE-1234` code, link and QR code. Everyone sees the same spin, card and wheel, and votes from their own phone. |
| Daily drop | A new dare at 7pm Nairobi time for 24 hours, countdown, streaks, and a calendar reminder. 42 dares, then they repeat. |
| Leaders and badges | All-time boards on the phone. Fearless, Coward, Drama King/Queen, Legend. |
| Safety | 16+ gate, rude names and phone numbers refused, report button, "Skip, too much" on Extreme. |
| PWA | Installs from the browser when online, and plays offline after one visit (rooms need internet). |

## Changed from the brief, on purpose

- **Gallery dare:** a player shows one photo *they* pick. Nobody browses another person's phone.
- **"Text your ex":** now a friend you have not spoken to in a while.
- **Money and effort forfeits** offer a free or gentler choice.
- **Kenya board:** no made-up players. It says "not open yet" until real scores exist.

## Tested

- 39 automated checks and the type check pass.
- Played in a simulated phone browser: add players, spin, truth and dare, locks, camera (with a fake camera), vote, wheel, scores, daily drop, offline play. No errors seen.
- A recorded test video came out 720 x 1280 and 15 seconds long, with the watermark and dare on it.
- Party mode: one host and three friends, including both sides reloading, against a **stand-in** for the online service.
- Fresh install, then `npm run dev`, played through.
- Every game screen checked on a 393 x 727 and a 360 x 640 phone: main buttons stay on screen, no sideways scrolling.
- Loudest sounds measured: no clipping.
- Load speed on simulated 3G with a slowed processor: usable in **about 1.8 s**, 235 KB. On weak 3G (750 kbit) it takes about **3.5 s**.

## Not tested yet: check these first

1. **Real party rooms.** My workspace cannot reach Supabase. Create a room and join from a second phone.
2. **A real Android phone and a real iPhone.** Record a dare, then send it to WhatsApp Status and TikTok. The game asks for a standard MP4 first. A phone that cannot make one records WebM or another kind of MP4, which WhatsApp may refuse.
3. **Sound on iPhone.** It may stay silent while the ringer switch is off.
4. **Very old phones.** None tried.

## Good to know

- **Online service:** `.env` points at your Supabase project **vibe-check**, using its public key. Rooms only pass live messages; nothing is written to its database. Their use counts towards that project's limits.
- **Free limits** (checked 30 Nov 2026): Supabase allows 200 phones connected at once and 2 million messages a month ([limits](https://supabase.com/docs/guides/realtime/limits), [pricing](https://supabase.com/docs/guides/realtime/pricing)). My estimate is about 70 hours of play a month in 8-phone rooms, or 250 in 4-phone rooms. One-phone play uses none of it.
- **Share unlock** cannot prove a message was sent. Opening the share is enough.
- **Extreme on one phone** stays locked: the brief ties it to friends joining.
- **Room codes** are four digits, so a stranger could guess one. You can remove anyone from the room panel.
- **Reports** hide the card on that phone and offer an email to `support@primegramx.co.ke` (change it in `components/sheets.tsx`). There is no admin screen.
- **Scores** live on each phone. Clearing the browser's data removes them.

## Turn on the Kenya board

1. In Supabase, open the SQL editor, paste `supabase/kenya-board.sql`, run it.
2. Add `NEXT_PUBLIC_KENYA_BOARD=on` to `.env`.
3. Build again.

Players choose whether to put a name on it. Phones send their own scores, so a determined person can fake them within the limits in the file. To hide a name:
`update public.aurora_dare_board set hidden = true where name = '...';`

## Change the words

| What | File |
|---|---|
| Truths | `lib/content/truths.ts` |
| Dares | `lib/content/dares.ts` |
| Forfeits | `lib/content/punishments.ts` |
| Daily drops | `lib/content/daily.ts` |

Run `npm test` after editing. It catches repeats, cards too long for the screen, and some unsafe words. It cannot judge whether a dare is a good idea, so read new ones yourself.

## Next steps, when you say

1. **Deploy** to Netlify.
2. **Prime Store:** once online, wrap it as an Android app and list it.

The launch plan is in `HOW_TO_GO_VIRAL.md`.
