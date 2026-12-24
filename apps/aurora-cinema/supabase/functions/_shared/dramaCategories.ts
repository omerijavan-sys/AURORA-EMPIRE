/**
 * Micro Drama categories. This is the only file to edit to add, remove, rename or reorder them.
 *
 * - `id`: used in links and in people's followed categories. Small letters and dashes. Don't change it later.
 * - `label`: what the chip says.
 * - `queries`: what Auri searches on YouTube, best first. The first one fills the start of the feed.
 * - `channels`: YouTube channels run by the drama apps themselves. Their newest uploads are mixed in, and that costs no search.
 * - `long`: whole dramas in one video, about an hour or more. These come only from the channels, because searches for them find mostly copies.
 *
 * After a change, build the website and deploy the function (`supabase functions deploy drama-shorts`): both read this file.
 * YouTube allows about 100 searches a day for the whole app, so more categories means each one refreshes less often.
 */
export interface DramaCategory { id: string; label: string; queries: string[]; channels?: string[]; long?: boolean }

const REELSHORT = 'UCTP044C5E93eiI0xFM6eVUQ'
const DRAMABOX = 'UC23wOTsr0ZZrZoyU2jWk6Kw'
const DRAMABOX_TOP = 'UCOIILLgKyzhtM-974ld1zgQ'
const DRAMAWAVE = 'UC_hRrpo7A9MpCr9D28BIZRw'
const STARDUST = 'UCaejXBXodD7rQwo_f4IYNvg'
const MY_DRAMA = 'UCaZ7lXHIPo8aU_b9VtmbjJw'
const SHORTMAX = 'UCd_vNKSkPHQYwwPi0nxE_kA'

export const DRAMA_CATEGORIES: DramaCategory[] = [
  { id: 'for-you', label: 'For You', queries: ['micro drama episode 1 english', 'short drama vertical series ep 1', 'reelshort drama episode', 'dramabox short drama english', 'best mini drama shorts eng sub', 'vertical drama part 1'], channels: [REELSHORT, DRAMABOX, DRAMAWAVE, SHORTMAX] },
  { id: 'full', label: 'Full Dramas', queries: [], channels: [STARDUST, MY_DRAMA, SHORTMAX, REELSHORT, DRAMABOX, DRAMABOX_TOP, DRAMAWAVE], long: true },
  { id: 'ceo-romance', label: 'CEO Romance', queries: ['CEO romance micro drama shorts', 'cold CEO falls in love short drama episode 1', 'my boss is my husband mini drama', 'CEO and secretary short drama english', 'flash marriage CEO vertical drama', 'CEO love story drama part 1'] },
  { id: 'billionaire', label: 'Billionaire', queries: ['billionaire husband short drama episode 1', 'secret billionaire micro drama', 'billionaire in disguise short drama', 'billionaire love story vertical drama', 'poor girl billionaire mini drama part 1', 'hidden billionaire identity revealed drama shorts'] },
  { id: 'revenge', label: 'Revenge', queries: ['revenge heiress micro drama', 'betrayed wife revenge short drama', 'revenge on cheating husband mini drama episode 1', 'ex wife revenge vertical drama', 'she came back for revenge short drama part 1', 'divorce revenge drama shorts'] },
  { id: 'mafia', label: 'Mafia', queries: ['mafia boss romance short drama', 'mafia wife micro drama episode 1', 'married to the mafia vertical drama', 'mafia king love story drama shorts', 'mafia princess short drama part 1', 'mafia don mini drama english'] },
  { id: 'werewolf', label: 'Werewolf / Alpha', queries: ['werewolf alpha luna short drama', 'rejected mate alpha king micro drama', 'alpha and omega werewolf vertical drama episode 1', 'luna rejected by alpha short drama', 'werewolf romance mini drama part 1', 'lycan king mate drama shorts'] },
  { id: 'reborn', label: 'Reborn / Second Chance', queries: ['reborn short drama english', 'reborn to take revenge micro drama episode 1', 'second chance love short drama', 'back in time rebirth mini drama eng sub', 'reborn heiress vertical drama part 1', 'second chance marriage drama shorts'] },
  { id: 'contract-marriage', label: 'Contract Marriage', queries: ['contract marriage short drama episode 1', 'fake marriage micro drama', 'contract wife vertical drama english', 'arranged marriage mini drama part 1', 'marriage of convenience short drama', 'flash marriage drama shorts eng sub'] },
  { id: 'secret-baby', label: 'Secret Baby', queries: ['secret baby short drama', 'secret baby billionaire micro drama episode 1', 'pregnant ex wife vertical drama', 'hidden twins daddy mini drama', 'she hid the baby from him short drama part 1', 'genius baby finds daddy drama eng sub'] },
  { id: 'rich-heiress', label: 'Rich Heiress', queries: ['secret heiress short drama', 'real heiress fake heiress micro drama episode 1', 'heiress hides her identity vertical drama', 'rich heiress returns mini drama', 'heiress in disguise short drama part 1', 'long lost heiress drama shorts'] },
  { id: 'chinese', label: 'Chinese Drama', queries: ['chinese short drama eng sub episode 1', 'chinese micro drama english subtitles', '短剧 eng sub shorts', 'chinese vertical drama CEO eng sub', 'chinese historical mini drama eng sub shorts', 'cdrama short drama part 1'] },
  { id: 'korean', label: 'Korean Drama', queries: ['korean short drama eng sub episode 1', 'korean web drama shorts eng sub', 'korean vertical drama series', '숏드라마 eng sub', 'korean mini drama romance shorts', 'kdrama short film romance part 1'] },
  { id: 'african', label: 'African / Nollywood', queries: ['nollywood short drama episode 1 shorts', 'african drama shorts part 1', 'nigerian skit drama series shorts', 'kenyan drama shorts episode', 'ghana drama short series part 1', 'african village drama shorts'] },
  { id: 'comedy', label: 'Comedy Skits', queries: ['comedy skit shorts', 'african comedy skit shorts', 'nigerian comedy skit short', 'kenyan comedy skit shorts', 'couple comedy skit shorts', 'office comedy skit part 1 shorts'] },
  { id: 'horror', label: 'Horror Shorts', queries: ['horror short film vertical', 'scary short drama part 1', 'horror micro drama episode 1', 'creepy short film shorts', 'ghost story short drama', 'horror skit part 1 shorts'] },
]

/** Every channel named above. Their descriptions often link their own Telegram group, which elsewhere is a sign of spam. */
export const OFFICIAL_CHANNELS = new Set(DRAMA_CATEGORIES.flatMap((c) => c.channels ?? []))
