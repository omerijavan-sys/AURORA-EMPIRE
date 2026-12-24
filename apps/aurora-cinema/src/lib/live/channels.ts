// Live TV: channels that their owners stream free on their own official YouTube channels.
// Each one plays through YouTube's own player ("live_stream?channel="), which always shows what that channel has live now.
// Only add a channel when the broadcaster itself streams it free to everyone. Not here on purpose:
// - Citizen TV, Inooro TV and Ramogi TV: their YouTube live streams are for paying channel members only (Dec 2026).
// - Unofficial IPTV lists and re-uploads of pay channels: the people who run them don't own the rights.
// Channel ids were checked on YouTube on 24 Dec 2026.

export type Region = 'Kenya' | 'Africa' | 'World' | 'Science'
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
  { slug: 'al-jazeera', name: 'Al Jazeera English', youtube: 'UCNye-wNBqNL5ZzHSJj3l8Bg', region: 'World', schedule: 'always', about: 'World news around the clock from Doha.', colors: ['#c98a00', '#3b2a00'], short: 'AJ' },
  { slug: 'dw-news', name: 'DW News', youtube: 'UCknLrEdhRCp1aegoMqRaCZg', region: 'World', schedule: 'always', about: 'Germany’s international broadcaster, in English.', colors: ['#0a5bd8', '#03224f'], short: 'DW' },
  { slug: 'france-24', name: 'FRANCE 24 English', youtube: 'UCQfwfsi5VrQ8yKZ-UWmAEFg', region: 'World', schedule: 'always', about: 'International news from Paris, 24 hours a day.', colors: ['#00a3e0', '#0b2340'], short: 'F24' },
  { slug: 'sky-news', name: 'Sky News', youtube: 'UCoMdktPbSTixAyNGwb-UYkQ', region: 'World', schedule: 'always', about: 'Breaking news from the UK and the world.', colors: ['#d6001c', '#1a1a5e'], short: 'SKY' },
  { slug: 'trt-world', name: 'TRT World', youtube: 'UC7fWeaHhqgM4Ry-RMpM2YYw', region: 'World', schedule: 'always', about: 'World news from Istanbul.', colors: ['#00b1c9', '#0b2b3a'], short: 'TRT' },
  { slug: 'cna', name: 'CNA', youtube: 'UC83jt4dlz1Gjl58fzQrrKZg', region: 'World', schedule: 'always', about: 'News on Asia and documentaries, from Singapore.', colors: ['#e41b23', '#3a0a0c'], short: 'CNA' },
  { slug: 'nasa', name: 'NASA', youtube: 'UCLA_DiR1FfKNvjuUpBHmylQ', region: 'Science', schedule: 'events', about: 'Launches, spacewalks and views from the space station.', colors: ['#0b3d91', '#fc3d21'], short: 'NASA' },
]

export const REGIONS: Region[] = ['Kenya', 'Africa', 'World', 'Science']

export const SCHEDULE_LABEL: Record<Schedule, string> = { always: 'Live 24/7', bulletins: 'Live at news times', events: 'Live at events' }

/** The channel's live page on YouTube, for when it can't play inside Auri. */
export const onYouTube = (c: Channel) => `https://www.youtube.com/channel/${c.youtube}/live`
