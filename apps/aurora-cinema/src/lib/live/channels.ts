// Live TV: channels that their owners stream free on their own official YouTube channels.
// Each one plays through YouTube's own player ("live_stream?channel="), which always shows what that channel has live now.
// Only add a channel when the broadcaster itself streams it free to everyone. Not here on purpose:
// - Citizen TV, Inooro TV and Ramogi TV: their YouTube live streams are for paying channel members only (Dec 2026).
// - Unofficial IPTV lists and re-uploads of pay channels: the people who run them don't own the rights.
// - Sports channels: broadcasters' match rights don't cover free streams, so official live sport isn't on YouTube.
// Channel ids were checked on YouTube on 24 Dec 2026 (the first 13 at 16:10 UTC, the rest at 16:25 UTC).

export type Region = 'Kenya' | 'Africa' | 'World' | 'Business' | 'Science' | 'Music'
/** always: a 24-hour stream. bulletins: live during its news bulletins. events: live for press briefings, courts and other events. */
export type Schedule = 'always' | 'bulletins' | 'events'

export interface Channel {
  /** Used in the address: #live/ntv-kenya */
  slug: string
  name: string
  /** The broadcaster's own YouTube channel. */
  youtube: string
  region: Region
  schedule: Schedule
  about: string
  /** Two colours for the channel's card, close to its own branding. */
  colors: [string, string]
  short: string
}

export const CHANNELS: Channel[] = [
  { slug: 'ntv-kenya', name: 'NTV Kenya', youtube: 'UCqBJ47FjJcl61fmSbcadAVg', region: 'Kenya', schedule: 'always', about: 'News, talk and current affairs from Nation Media Group.', colors: ['#0a4ea3', '#e2231a'], short: 'NTV' },
  { slug: 'ktn-news', name: 'KTN News', youtube: 'UCKVsdeoHExltrWMuK0hOWmg', region: 'Kenya', schedule: 'always', about: 'Free live news from Kenya and East Africa, from the Standard Group.', colors: ['#0b6fb8', '#e0322b'], short: 'KTN' },
  { slug: 'k24', name: 'K24 TV', youtube: 'UCt3SE-Mvs3WwP7UW-PiFdqQ', region: 'Kenya', schedule: 'always', about: 'News and shows from Mediamax.', colors: ['#f08a1c', '#c2185b'], short: 'K24' },
  { slug: 'kbc-channel-1', name: 'KBC Channel 1', youtube: 'UCypNjM5hP1qcUqQZe57jNfg', region: 'Kenya', schedule: 'bulletins', about: 'The Kenya Broadcasting Corporation. Live during its news bulletins.', colors: ['#b3121b', '#d4a017'], short: 'KBC' },
  { slug: 'africanews', name: 'Africanews', youtube: 'UC1_E8NeF5QHY2dtdLRBCCLA', region: 'Africa', schedule: 'always', about: 'News from across Africa, in English.', colors: ['#f2b705', '#1d1d1b'], short: 'AN' },
  { slug: 'sabc-news', name: 'SABC News', youtube: 'UC8yH-uI81UUtEMDsowQyx1g', region: 'Africa', schedule: 'events', about: 'South Africa’s public broadcaster. Live for briefings, courts and big events.', colors: ['#1c1c1c', '#e8a317'], short: 'SABC' },
  { slug: 'channels-tv', name: 'Channels Television', youtube: 'UCEXGDNclvmg6RW0vipJYsTQ', region: 'Africa', schedule: 'always', about: 'Nigeria’s news channel, live around the clock from Lagos.', colors: ['#0a3d91', '#e31e24'], short: 'CTV' },
  { slug: 'tvc-news', name: 'TVC News Nigeria', youtube: 'UCgp4A6I8LCWrhUzn-5SbKvA', region: 'Africa', schedule: 'events', about: 'Nigerian news. Live for briefings and big events.', colors: ['#1b2a6b', '#c8102e'], short: 'TVC' },
  { slug: 'joynews', name: 'JoyNews', youtube: 'UChd1DEecCRlxaa0-hvPACCw', region: 'Africa', schedule: 'bulletins', about: 'News and debate from Ghana. Live during its shows.', colors: ['#1d2a6d', '#e4002b'], short: 'JOY' },
  { slug: 'enca', name: 'eNCA', youtube: 'UCI3RT5PGmdi1KVp9FG_CneA', region: 'Africa', schedule: 'events', about: 'South African news. Live for inquiries, courts and big events.', colors: ['#0072bc', '#d71920'], short: 'eNCA' },
  { slug: 'al-jazeera', name: 'Al Jazeera English', youtube: 'UCNye-wNBqNL5ZzHSJj3l8Bg', region: 'World', schedule: 'always', about: 'World news around the clock from Doha.', colors: ['#c98a00', '#3b2a00'], short: 'AJ' },
  { slug: 'dw-news', name: 'DW News', youtube: 'UCknLrEdhRCp1aegoMqRaCZg', region: 'World', schedule: 'always', about: 'Germany’s international broadcaster, in English.', colors: ['#0a5bd8', '#03224f'], short: 'DW' },
  { slug: 'france-24', name: 'FRANCE 24 English', youtube: 'UCQfwfsi5VrQ8yKZ-UWmAEFg', region: 'World', schedule: 'always', about: 'International news from Paris, 24 hours a day.', colors: ['#00a3e0', '#0b2340'], short: 'F24' },
  { slug: 'sky-news', name: 'Sky News', youtube: 'UCoMdktPbSTixAyNGwb-UYkQ', region: 'World', schedule: 'always', about: 'Breaking news from the UK and the world.', colors: ['#d6001c', '#1a1a5e'], short: 'SKY' },
  { slug: 'trt-world', name: 'TRT World', youtube: 'UC7fWeaHhqgM4Ry-RMpM2YYw', region: 'World', schedule: 'always', about: 'World news from Istanbul.', colors: ['#00b1c9', '#0b2b3a'], short: 'TRT' },
  { slug: 'cna', name: 'CNA', youtube: 'UC83jt4dlz1Gjl58fzQrrKZg', region: 'World', schedule: 'always', about: 'News on Asia and documentaries, from Singapore.', colors: ['#e41b23', '#3a0a0c'], short: 'CNA' },
  { slug: 'euronews', name: 'Euronews', youtube: 'UCSrZ3UV4jOidv8ppoVuvW9Q', region: 'World', schedule: 'always', about: 'European and world news in English, 24 hours a day.', colors: ['#0b1f4b', '#e4003a'], short: 'EN' },
  { slug: 'nbc-news-now', name: 'NBC News NOW', youtube: 'UCeY0bbntWzzVIaj2z3QigXg', region: 'World', schedule: 'always', about: 'Breaking news from the United States, streamed every day.', colors: ['#6e3fa3', '#f37021'], short: 'NBC' },
  { slug: 'livenow-fox', name: 'LiveNOW from FOX', youtube: 'UCJg9wBPyKMNA5sRDnvzmkdg', region: 'World', schedule: 'always', about: 'Live events and breaking news as they happen, without commentary.', colors: ['#003366', '#d71f26'], short: 'NOW' },
  { slug: 'cbs-news', name: 'CBS News', youtube: 'UC8p1vwvWtl6T73JiExfWs1g', region: 'World', schedule: 'events', about: 'American news. Live for hearings, launches and big events.', colors: ['#1a1a1a', '#5a5a5a'], short: 'CBS' },
  { slug: 'wion', name: 'WION', youtube: 'UC_gUM8rL-Lrg6O3adPW9K1g', region: 'World', schedule: 'always', about: 'World news from India.', colors: ['#c8102e', '#3a0010'], short: 'WION' },
  { slug: 'nhk-world', name: 'NHK WORLD-JAPAN', youtube: 'UCSPEjw8F2nQDtmUKPFNF7_A', region: 'World', schedule: 'always', about: 'News from Japan and Asia every hour, in English.', colors: ['#e60012', '#2b2b2b'], short: 'NHK' },
  { slug: 'al-jazeera-arabic', name: 'Al Jazeera Arabic', youtube: 'UCfiwzLy-8yKzIbsmZTzxDgw', region: 'World', schedule: 'always', about: 'Al Jazeera’s main channel, in Arabic.', colors: ['#c98a00', '#1f1500'], short: 'AJA' },
  { slug: 'france-24-fr', name: 'FRANCE 24 Français', youtube: 'UCCCPCZNChQdGa9EkATeye4g', region: 'World', schedule: 'always', about: 'FRANCE 24 in French, 24 hours a day.', colors: ['#00a3e0', '#13294b'], short: 'F24' },
  { slug: 'bloomberg', name: 'Bloomberg Television', youtube: 'UCIALMKvObZNtJ6AmdCLP7Lg', region: 'Business', schedule: 'always', about: 'Markets, business and economics, live all day.', colors: ['#2800d7', '#0b0b0b'], short: 'BBG' },
  { slug: 'nasa', name: 'NASA', youtube: 'UCLA_DiR1FfKNvjuUpBHmylQ', region: 'Science', schedule: 'events', about: 'Launches, spacewalks and views from the space station.', colors: ['#0b3d91', '#fc3d21'], short: 'NASA' },
  { slug: 'lofi-girl', name: 'Lofi Girl', youtube: 'UCSJ4gkVC6NrvII8umztf0Ow', region: 'Music', schedule: 'always', about: 'Calm lofi beats to study and relax to, around the clock.', colors: ['#6b4fbb', '#f2a65a'], short: 'LOFI' },
]

export const REGIONS: Region[] = ['Kenya', 'Africa', 'World', 'Business', 'Science', 'Music']

export const SCHEDULE_LABEL: Record<Schedule, string> = { always: 'Live 24/7', bulletins: 'Live at news times', events: 'Live at events' }

/** The channel's live page on YouTube, for when it can't play inside Auri. */
export const onYouTube = (c: Channel) => `https://www.youtube.com/channel/${c.youtube}/live`
