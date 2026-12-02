# How to get Aurora Dare spreading

No plan can promise that a game goes viral. This one gets real people playing, makes their videos easy to post, and tells you what to watch.

## Rules for every post

- Post a video only when **everyone in it says yes**. If someone asks you to delete it, delete it.
- The game is **16+**. Leave out anyone younger, and don't pitch it to them.
- No school uniforms, house numbers, phone numbers or chats on screen.
- If you are paid, or you pay someone, say so, and turn on TikTok's content disclosure setting. Turn it on for your own promotion too.
- No bought views, no fake comments, no invented player numbers.

## 10 TikTok scripts

Replace `{link}` with your address. Film upright. Put the best moment in the first two seconds.

### 1. The bottle chooses (15 s)
1. Close-up of the spinning bottle, drumroll up loud. Text: **"Bottle inachagua victim..."**
2. Whip to faces as the ticks slow down.
3. It lands. Everyone points and shouts the name.
4. Their face. Text: **"Truth ama dare?"**

Caption: `Nani angekimbia hapa? Tag huyo msee. #AuroraDare #KenyanTikTok`

### 2. Mheshimiwa Chapati (20 s)
1. Card on screen: "Mimic a politician promising free chapati. No real names."
2. Dare Cam clip: the full speech from a chair "podium".
3. Friends cheering as supporters.
4. Phone showing the PASS button.

Caption: `Manifesto yake ni chapo tu. PASS ama FAIL? #AuroraDare`

### 3. Refused? The wheel (15 s)
1. Player shakes their head. Text: **"Akakataa..."**
2. Finger hits SPIN THE PUNISHMENT WHEEL.
3. Stay on the wheel until it stops. Sound on.
4. Cut to them doing the forfeit.

Caption: `Kukataa pia ni gharama. #AuroraDare #PunishmentWheel`

### 4. Today only (15 s, post just after 7pm)
1. Screen recording of the countdown. Text: **"Dare ya leo inaisha kesho 7pm"**
2. The card.
3. You doing it.
4. Text: **"Zamu yako. Stitch hii."**

Caption: `TODAY ONLY. Una masaa 24. {link} #AuroraDare #DailyDare`

### 5. How mathee calls you (20 s)
1. Card: "Act out how mathee calls you using all your names."
2. The performance, full volume.
3. Friends doing the "coming!" reply.

Caption: `Akitaja majina yote, imeisha. Yako husema aje? #AuroraDare`

### 6. Chama night (25 s)
1. Adults round a table, phone in the middle. Text: **"Chama imeisha mapema, so..."**
2. Spin. Treasurer gets picked.
3. Their dare.
4. Wheel lands on 50 BOB: coins into the pot, or the free song.

Caption: `Agenda ya mwisho: dare. #AuroraDare #Chama`

### 7. One-person football match (25 s)
1. Card on screen.
2. Striker, keeper, commentator, fans: one person, fast cuts.
3. Group erupts at the "goal".

Caption: `Gor ama AFC wamsign. #AuroraDare`

### 8. Same spin, every phone (15 s)
1. Four phones side by side on a table, same room code.
2. One friend taps spin on their own phone.
3. All four bottles move together and stop on one name.

Caption: `Room code tu. Hakuna download. #AuroraDare`

### 9. Coward of the night (15 s)
1. Text: **"Tumemaliza. Matokeo:"**
2. Reveal the scoreboard: Bravest, then Coward.
3. The Bravest gets a paper crown. The Coward defends themselves.

Caption: `Kuna mtu anadai rematch. #AuroraDare`

### 10. Ten seconds to chaos (15 s)
1. Timer on screen. Type five names with commas.
2. Tap Let's spin, tap Spin.
3. Stop the timer when it lands on someone. Their reaction.

Caption: `Sherehe imeboeka? Hii hapa: {link} #AuroraDare`

## 10 Status captions

1. Nimepata game ya kuharibu urafiki (kwa upendo). Nani yuko ndani? {link}
2. Leo usiku: truth ama dare. Kuja na ujasiri. {link}
3. Bottle imenichagua mara tatu. Nadhani imenizoea. {link}
4. Dare ya leo inaisha saa 1 jioni. Umefanya? {link}
5. Kama wewe ni mnoma, spin. {link}
6. Wheel ya punishment haina huruma. Jaribu. {link}
7. Nataka watu 3 wa kujiunga na room yangu tufungue Extreme. {link}
8. Squad yenu ina coward mmoja. Hii game itamtoa. {link}
9. Hakuna app ya kudownload. Fungua link tu. {link}
10. Dare King wa estate yetu ni mimi. Pinga ukitumia hii: {link}

## Launch plan

December is a good month to start: people are home, visiting and meeting up.

### Before anyone hears of it (1 to 2 days)
- [ ] Put the game online and pick the address you will keep.
- [ ] Record a dare on an Android phone and an iPhone; post both to WhatsApp Status and TikTok. Fix this first if either refuses the video.
- [ ] Play one room with four real phones.
- [ ] Open the TikTok account. Film six of the scripts.

### Week 1: three groups, not three thousand people
- [ ] Host three game nights with different friend groups: campus, estate, chama or family adults.
- [ ] Watch silently. Where do they get stuck? Which cards get laughs? Which get skipped or reported?
- [ ] Post one or two videos a day.
- [ ] Every day at 6:55pm put "Dare inadrop in 5" on your Status.

### Week 2: let players carry it
- [ ] Ask each group to post one video with `#AuroraDare` and their room's best moment.
- [ ] Reply to good comments with a video.
- [ ] Offer five small local creators a game night. Disclose anything you give them.
- [ ] Cut or rewrite cards people skip. Add ten new ones from comments.

### Week 3 onwards: keep a reason to return
- [ ] Turn on the Kenya board (see `DONE.md`) and announce the week's Bravest.
- [ ] Add fresh daily drops. There are 42; after that they repeat.
- [ ] Run one themed week: music, food, matatu, football.

## What to watch

The game has **no analytics**, so look at:

| Question | Where to look |
|---|---|
| Are videos spreading? | Views, shares and posts under `#AuroraDare` |
| Are people arriving? | Web requests and bandwidth in Netlify |
| Are rooms used? | Realtime reports in Supabase |
| What is wrong? | Report emails and comments |

## Before a big push: check your limits

Free plans have ceilings, and a good day can hit them.

- **Netlify:** the free plan has a hard limit of 300 credits a month; a production deploy costs 15, a gigabyte of traffic 20, and 10,000 requests 2 ([source](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)). A new player downloads about a third of a megabyte, so my estimate is around 20,000 new players a month if nothing else on your account used credits. Your other sites share the allowance.
- **Supabase:** 200 phones connected at once and 2 million messages a month (see `DONE.md`).

Check your own dashboards before upgrading anything.

## Bring it back to Aurora

- Link Aurora Dare from Prime Store and your other apps once it is online.
- Keep the watermark. Every posted dare then shows the name and, online, the address.
