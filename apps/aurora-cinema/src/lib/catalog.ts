import type { Badge, Episode, MediaType, Person, Season, Title, TitleDetail } from './types'

/**
 * Built-in catalog. The app renders from this whenever the TMDB proxy is not configured
 * or unreachable, so the experience is complete before an API key is added.
 */
interface Seed extends Omit<Title, 'badges'> {
  cast?: [string, string][]
  crew?: [string, string][]
  providers?: string[]
  seasons?: Season[]
}

const ep = (names: string[], runtime: number): Episode[] =>
  names.map((name, i) => ({ number: i + 1, name, runtime }))

const S = (
  id: number,
  type: MediaType,
  title: string,
  year: number,
  runtime: number | null,
  genres: string[],
  rating: number,
  poster: string | null,
  backdrop: string | null,
  trailer: string | null,
  accent: string,
  overview: string,
  tags: string[],
  extra: Partial<Seed> = {},
): Seed => ({ id, type, title, year, runtime, genres, rating, poster, backdrop, trailer, accent, overview, tags, ...extra })

const seeds: Seed[] = [
  S(27205, 'movie', 'Inception', 2010, 148, ['Action', 'Sci-Fi', 'Thriller'], 8.4, '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg', '/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg', 'YoHD9XEInc0', '#3b6ea8',
    'Cobb, a skilled thief who steals secrets from deep within the subconscious during the dream state, is offered a chance at redemption: plant an idea instead of stealing one.',
    ['mind-bending', 'heist', 'dreams', 'twist', 'nolan', 'cerebral'],
    { tagline: 'Your mind is the scene of the crime.', cast: [['Leonardo DiCaprio', 'Cobb'], ['Joseph Gordon-Levitt', 'Arthur'], ['Elliot Page', 'Ariadne'], ['Tom Hardy', 'Eames'], ['Ken Watanabe', 'Saito'], ['Cillian Murphy', 'Robert Fischer']], crew: [['Christopher Nolan', 'Director'], ['Hans Zimmer', 'Original Music'], ['Wally Pfister', 'Cinematography']], providers: ['Netflix', 'Apple TV'] }),
  S(157336, 'movie', 'Interstellar', 2014, 169, ['Adventure', 'Drama', 'Sci-Fi'], 8.4, '/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', '/xJHokMbljvjADYdit5fK5VQsXEG.jpg', 'zSWdZVtXT7E', '#c08a3e',
    'With Earth failing, a team of explorers travels through a wormhole in search of a new home for humanity — and a father races time itself to return to his daughter.',
    ['space', 'epic', 'emotional', 'time', 'nolan', 'cerebral'],
    { tagline: 'Mankind was born on Earth. It was never meant to die here.', cast: [['Matthew McConaughey', 'Cooper'], ['Anne Hathaway', 'Brand'], ['Jessica Chastain', 'Murph'], ['Michael Caine', 'Professor Brand'], ['Mackenzie Foy', 'Young Murph']], crew: [['Christopher Nolan', 'Director'], ['Hans Zimmer', 'Original Music'], ['Hoyte van Hoytema', 'Cinematography']], providers: ['Prime Video', 'Apple TV'] }),
  S(155, 'movie', 'The Dark Knight', 2008, 152, ['Action', 'Crime', 'Drama'], 8.5, '/qJ2tW6WMUDux911r6m7haRef0WH.jpg', '/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg', 'EXeTwQWrcwY', '#2f4a6b',
    'Batman, Lieutenant Gordon and District Attorney Harvey Dent set out to dismantle Gotham\'s organized crime — until a criminal mastermind known as the Joker plunges the city into chaos.',
    ['superhero', 'villain', 'crime', 'intense', 'nolan'],
    { tagline: 'Why so serious?', cast: [['Christian Bale', 'Bruce Wayne'], ['Heath Ledger', 'Joker'], ['Aaron Eckhart', 'Harvey Dent'], ['Gary Oldman', 'James Gordon'], ['Maggie Gyllenhaal', 'Rachel Dawes']], crew: [['Christopher Nolan', 'Director'], ['Hans Zimmer', 'Original Music']], providers: ['Max', 'Apple TV'] }),
  S(693134, 'movie', 'Dune: Part Two', 2024, 166, ['Sci-Fi', 'Adventure'], 8.2, '/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', '/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg', 'Way9Dexny3w', '#c9793a',
    'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family, facing a choice between love and the fate of the universe.',
    ['epic', 'desert', 'space', 'spectacle', 'war'],
    { tagline: 'Long live the fighters.', cast: [['Timothée Chalamet', 'Paul Atreides'], ['Zendaya', 'Chani'], ['Rebecca Ferguson', 'Jessica'], ['Javier Bardem', 'Stilgar'], ['Austin Butler', 'Feyd-Rautha'], ['Florence Pugh', 'Princess Irulan']], crew: [['Denis Villeneuve', 'Director'], ['Hans Zimmer', 'Original Music'], ['Greig Fraser', 'Cinematography']], providers: ['Max', 'Apple TV'] }),
  S(872585, 'movie', 'Oppenheimer', 2023, 180, ['Drama', 'History'], 8.1, '/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', '/nb3xI8XI3w4pMVZ38VijbsyBqP4.jpg', 'uYPbbksJxIg', '#b5532e',
    'The story of J. Robert Oppenheimer and the Manhattan Project — the race to build the atomic bomb, and the reckoning that followed.',
    ['biopic', 'history', 'intense', 'nolan', 'cerebral', 'awards'],
    { cast: [['Cillian Murphy', 'J. Robert Oppenheimer'], ['Emily Blunt', 'Kitty Oppenheimer'], ['Matt Damon', 'Leslie Groves'], ['Robert Downey Jr.', 'Lewis Strauss'], ['Florence Pugh', 'Jean Tatlock']], crew: [['Christopher Nolan', 'Director'], ['Ludwig Göransson', 'Original Music']], providers: ['Prime Video', 'Apple TV'] }),
  S(545611, 'movie', 'Everything Everywhere All at Once', 2022, 139, ['Action', 'Comedy', 'Sci-Fi'], 7.8, '/w3LxiVYdWWRvEVdn5RYq6jIqkb1.jpg', null, 'wxN1T1uxQ2g', '#8e44ad',
    'An exhausted laundromat owner discovers she must connect with parallel-universe versions of herself to stop a threat to the multiverse — and to her family.',
    ['mind-bending', 'multiverse', 'funny', 'emotional', 'weird', 'awards'],
    { cast: [['Michelle Yeoh', 'Evelyn Wang'], ['Ke Huy Quan', 'Waymond Wang'], ['Stephanie Hsu', 'Joy Wang'], ['Jamie Lee Curtis', 'Deirdre']], crew: [['Daniel Kwan', 'Director'], ['Daniel Scheinert', 'Director']], providers: ['Prime Video'] }),
  S(76341, 'movie', 'Mad Max: Fury Road', 2015, 120, ['Action', 'Adventure', 'Sci-Fi'], 7.6, '/hA2ple9q4qnwxp3hKVNhroipsir.jpg', '/phszHPFVhPHhMZgo0fWTKBDQsJA.jpg', 'hEJnMQG9ev8', '#d9822b',
    'In a post-apocalyptic wasteland, Max joins Imperator Furiosa in a high-octane flight across the desert from a tyrant and his war party.',
    ['adrenaline', 'chase', 'desert', 'spectacle', 'crowd-pleaser'],
    { cast: [['Tom Hardy', 'Max Rockatansky'], ['Charlize Theron', 'Imperator Furiosa'], ['Nicholas Hoult', 'Nux']], crew: [['George Miller', 'Director']], providers: ['Max'] }),
  S(335984, 'movie', 'Blade Runner 2049', 2017, 164, ['Sci-Fi', 'Drama'], 7.6, '/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg', null, 'gCcx85zbxz4', '#e0782f',
    'A young blade runner\'s discovery of a long-buried secret leads him on a search for Rick Deckard, missing for thirty years.',
    ['neo-noir', 'cyberpunk', 'atmospheric', 'slow-burn', 'cerebral'],
    { cast: [['Ryan Gosling', 'K'], ['Harrison Ford', 'Rick Deckard'], ['Ana de Armas', 'Joi'], ['Sylvia Hoeks', 'Luv']], crew: [['Denis Villeneuve', 'Director'], ['Roger Deakins', 'Cinematography']], providers: ['Netflix'] }),
  S(329865, 'movie', 'Arrival', 2016, 116, ['Drama', 'Sci-Fi', 'Mystery'], 7.6, '/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg', null, 'tFMo3UJ4B4g', '#6c7a89',
    'When mysterious spacecraft touch down worldwide, a linguist leads the effort to communicate — and uncovers a truth that reshapes her own life.',
    ['mind-bending', 'aliens', 'emotional', 'cerebral', 'twist'],
    { cast: [['Amy Adams', 'Louise Banks'], ['Jeremy Renner', 'Ian Donnelly'], ['Forest Whitaker', 'Colonel Weber']], crew: [['Denis Villeneuve', 'Director']], providers: ['Paramount+'] }),
  S(577922, 'movie', 'Tenet', 2020, 150, ['Action', 'Thriller', 'Sci-Fi'], 7.2, '/k68nPLbIST6NP96JmTxmZijEvCA.jpg', null, 'LdOM0x0XDMo', '#3d5c7a',
    'Armed with one word, a secret agent fights for the survival of the world in a mission that unfolds beyond real time.',
    ['mind-bending', 'spy', 'time', 'nolan', 'heist'],
    { cast: [['John David Washington', 'The Protagonist'], ['Robert Pattinson', 'Neil'], ['Elizabeth Debicki', 'Kat']], crew: [['Christopher Nolan', 'Director'], ['Ludwig Göransson', 'Original Music']], providers: ['Max'] }),
  S(45612, 'movie', 'Source Code', 2011, 93, ['Sci-Fi', 'Thriller', 'Mystery'], 7.2, null, null, 'NkJpmuBQ0p4', '#4a6fa5',
    'A soldier wakes in another man\'s body on a commuter train and must relive its final eight minutes until he finds the bomber.',
    ['mind-bending', 'time loop', 'twist', 'tense'],
    { cast: [['Jake Gyllenhaal', 'Colter Stevens'], ['Michelle Monaghan', 'Christina'], ['Vera Farmiga', 'Colleen Goodwin']], crew: [['Duncan Jones', 'Director']], providers: ['Prime Video'] }),
  S(206487, 'movie', 'Predestination', 2014, 97, ['Sci-Fi', 'Thriller'], 7.4, null, null, 'Rr9H_twXyKk', '#7a5c3d',
    'A temporal agent embarks on a final time-travelling assignment to stop the one criminal who has always eluded him.',
    ['mind-bending', 'time', 'twist', 'cerebral'],
    { cast: [['Ethan Hawke', 'The Barkeep'], ['Sarah Snook', 'The Unmarried Mother']], crew: [['Michael Spierig', 'Director'], ['Peter Spierig', 'Director']], providers: ['Prime Video'] }),
  S(264660, 'movie', 'Ex Machina', 2015, 108, ['Drama', 'Sci-Fi', 'Thriller'], 7.6, null, null, 'EoQuVnKhxaM', '#2c8a8a',
    'A programmer is invited to administer a Turing test to a breathtaking humanoid A.I. — and begins to question who is testing whom.',
    ['mind-bending', 'ai', 'twist', 'slow-burn', 'cerebral'],
    { cast: [['Domhnall Gleeson', 'Caleb'], ['Alicia Vikander', 'Ava'], ['Oscar Isaac', 'Nathan']], crew: [['Alex Garland', 'Director']], providers: ['Netflix'] }),
  S(59967, 'movie', 'Looper', 2012, 119, ['Action', 'Sci-Fi', 'Thriller'], 6.9, null, null, '2iQuhsmtfHw', '#a0642c',
    'A mob hitman who kills targets sent back from the future faces his toughest job when his next mark is his older self.',
    ['mind-bending', 'time', 'twist', 'action'],
    { cast: [['Joseph Gordon-Levitt', 'Joe'], ['Bruce Willis', 'Old Joe'], ['Emily Blunt', 'Sara']], crew: [['Rian Johnson', 'Director']], providers: ['Netflix'] }),
  S(137113, 'movie', 'Edge of Tomorrow', 2014, 113, ['Action', 'Sci-Fi'], 7.6, null, null, 'vw61gCe2oqI', '#5b6f4a',
    'An officer thrown into combat against an alien invasion finds himself reliving the same deadly day — and getting better each time.',
    ['time loop', 'adrenaline', 'crowd-pleaser', 'mind-bending'],
    { cast: [['Tom Cruise', 'Cage'], ['Emily Blunt', 'Rita Vrataski']], crew: [['Doug Liman', 'Director']], providers: ['Max'] }),
  S(496243, 'movie', 'Parasite', 2019, 132, ['Comedy', 'Thriller', 'Drama'], 8.5, '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', null, '5xH0HfJHsaY', '#4f6b3a',
    'The penniless Kim family schemes its way into the lives of the wealthy Parks — until an unexpected discovery upends everything.',
    ['twist', 'dark comedy', 'awards', 'tense', 'international'],
    { cast: [['Song Kang-ho', 'Kim Ki-taek'], ['Lee Sun-kyun', 'Park Dong-ik'], ['Cho Yeo-jeong', 'Choi Yeon-kyo'], ['Choi Woo-shik', 'Kim Ki-woo']], crew: [['Bong Joon-ho', 'Director']], providers: ['Max'] }),
  S(603692, 'movie', 'John Wick: Chapter 4', 2023, 169, ['Action', 'Thriller', 'Crime'], 7.7, '/vZloFAK7NmvMGKE7VkF5UHaz0I.jpg', null, 'qEVUtrk8_B4', '#9a2f3f',
    'John Wick uncovers a path to defeating the High Table — but before he can earn his freedom, he must face a new enemy with powerful alliances across the globe.',
    ['adrenaline', 'crowd-pleaser', 'stylish', 'revenge'],
    { cast: [['Keanu Reeves', 'John Wick'], ['Donnie Yen', 'Caine'], ['Bill Skarsgård', 'Marquis'], ['Laurence Fishburne', 'Bowery King']], crew: [['Chad Stahelski', 'Director']], providers: ['Prime Video'] }),
  S(361743, 'movie', 'Top Gun: Maverick', 2022, 131, ['Action', 'Drama'], 8.2, '/62HCnUTziyWcpDaBO2i1DX17ljH.jpg', null, 'giXco2jaZ_4', '#c4833a',
    'After thirty years, Maverick is called back to train an elite group of graduates for a mission no living pilot has ever seen.',
    ['adrenaline', 'crowd-pleaser', 'feel-good', 'spectacle'],
    { cast: [['Tom Cruise', 'Maverick'], ['Miles Teller', 'Rooster'], ['Jennifer Connelly', 'Penny'], ['Glen Powell', 'Hangman']], crew: [['Joseph Kosinski', 'Director']], providers: ['Paramount+'] }),
  S(569094, 'movie', 'Spider-Man: Across the Spider-Verse', 2023, 140, ['Animation', 'Action', 'Adventure'], 8.3, '/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg', null, 'cqGjhVJWtEg', '#d6336c',
    'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its very existence.',
    ['multiverse', 'stylish', 'crowd-pleaser', 'family', 'superhero'],
    { cast: [['Shameik Moore', 'Miles Morales (voice)'], ['Hailee Steinfeld', 'Gwen Stacy (voice)'], ['Oscar Isaac', 'Miguel O\'Hara (voice)']], crew: [['Joaquim Dos Santos', 'Director'], ['Kemp Powers', 'Director'], ['Justin K. Thompson', 'Director']], providers: ['Netflix'] }),
  S(603, 'movie', 'The Matrix', 1999, 136, ['Action', 'Sci-Fi'], 8.2, '/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg', null, 'vKQi3bBA1y8', '#2e8b57',
    'A hacker learns that his reality is a simulation and joins a rebellion against the machines that control it.',
    ['mind-bending', 'cyberpunk', 'classic', 'adrenaline'],
    { cast: [['Keanu Reeves', 'Neo'], ['Laurence Fishburne', 'Morpheus'], ['Carrie-Anne Moss', 'Trinity'], ['Hugo Weaving', 'Agent Smith']], crew: [['Lana Wachowski', 'Director'], ['Lilly Wachowski', 'Director']], providers: ['Max'] }),
  S(94329, 'movie', 'The Raid', 2011, 101, ['Action', 'Thriller', 'Crime'], 7.5, null, null, 'm6Q7KnXpNOg', '#7d3a2a',
    'A SWAT team trapped in a tower block run by a ruthless drug lord must fight its way up, floor by floor.',
    ['adrenaline', 'martial arts', 'crowd-pleaser', 'international'],
    { cast: [['Iko Uwais', 'Rama'], ['Yayan Ruhian', 'Mad Dog']], crew: [['Gareth Evans', 'Director']], providers: ['Netflix'] }),
  S(579974, 'movie', 'RRR', 2022, 187, ['Action', 'Drama'], 7.8, null, null, 'NgBoMJy386M', '#c0392b',
    'Two legendary revolutionaries forge a fierce friendship in 1920s India before finding themselves on opposite sides.',
    ['spectacle', 'crowd-pleaser', 'friendship', 'international', 'musical'],
    { cast: [['N.T. Rama Rao Jr.', 'Bheem'], ['Ram Charan', 'Raju'], ['Alia Bhatt', 'Sita']], crew: [['S. S. Rajamouli', 'Director']], providers: ['Netflix'] }),
  S(284054, 'movie', 'Black Panther', 2018, 134, ['Action', 'Adventure', 'Sci-Fi'], 7.4, '/uxzzxijgPIY7slzFvMotPv8wjKA.jpg', null, 'xjDjIWPwcPU', '#6a3fa0',
    'T\'Challa returns home to Wakanda to take his place as king — and must defend his nation from a challenger with a claim to the throne.',
    ['superhero', 'african', 'crowd-pleaser', 'spectacle'],
    { cast: [['Chadwick Boseman', 'T\'Challa'], ['Michael B. Jordan', 'Erik Killmonger'], ['Lupita Nyong\'o', 'Nakia'], ['Danai Gurira', 'Okoye'], ['Letitia Wright', 'Shuri']], crew: [['Ryan Coogler', 'Director'], ['Ludwig Göransson', 'Original Music']], providers: ['Disney+'] }),
  S(724495, 'movie', 'The Woman King', 2022, 135, ['Action', 'Drama', 'History'], 7.8, '/438QXt1E3WJWb3PqNniK0tAE5c1.jpg', null, '3RDaPV_rJ1Y', '#b8742a',
    'The story of the Agojie, the all-female warrior unit that protected the West African Kingdom of Dahomey in the 1800s.',
    ['african', 'epic', 'history', 'empowering'],
    { cast: [['Viola Davis', 'Nanisca'], ['Thuso Mbedu', 'Nawi'], ['Lashana Lynch', 'Izogie'], ['John Boyega', 'King Ghezo']], crew: [['Gina Prince-Bythewood', 'Director']], providers: ['Netflix'] }),
  S(419430, 'movie', 'Get Out', 2017, 104, ['Horror', 'Mystery', 'Thriller'], 7.6, null, null, 'DzfpyUB60YY', '#5c3d2e',
    'A young man\'s visit to his girlfriend\'s family estate turns from uneasy to nightmarish.',
    ['scary', 'twist', 'social thriller', 'tense'],
    { cast: [['Daniel Kaluuya', 'Chris Washington'], ['Allison Williams', 'Rose Armitage'], ['Catherine Keener', 'Missy Armitage']], crew: [['Jordan Peele', 'Director']], providers: ['Netflix'] }),
  S(546554, 'movie', 'Knives Out', 2019, 131, ['Comedy', 'Crime', 'Mystery'], 7.8, null, null, 'qGqiHJTsRkQ', '#8b5a2b',
    'A detective investigates the death of a wealthy crime novelist whose eccentric family all had a motive.',
    ['whodunit', 'funny', 'crowd-pleaser', 'twist', 'cozy'],
    { cast: [['Daniel Craig', 'Benoit Blanc'], ['Ana de Armas', 'Marta Cabrera'], ['Chris Evans', 'Ransom Drysdale'], ['Jamie Lee Curtis', 'Linda Drysdale']], crew: [['Rian Johnson', 'Director']], providers: ['Prime Video'] }),

  S(1396, 'tv', 'Breaking Bad', 2008, 47, ['Drama', 'Crime'], 8.9, '/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg', '/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', 'HhesaQXLuRY', '#5f8d3e',
    'A chemistry teacher diagnosed with terminal cancer teams up with a former student to secure his family\'s future by manufacturing and selling methamphetamine.',
    ['binge', 'crime', 'intense', 'antihero', 'classic'],
    { seasonsCount: 5, cast: [['Bryan Cranston', 'Walter White'], ['Aaron Paul', 'Jesse Pinkman'], ['Anna Gunn', 'Skyler White'], ['Dean Norris', 'Hank Schrader'], ['Bob Odenkirk', 'Saul Goodman']], crew: [['Vince Gilligan', 'Creator']], providers: ['Netflix'],
      seasons: [{ number: 1, name: 'Season 1', episodeCount: 7, episodes: ep(['Pilot', "Cat's in the Bag...", "...And the Bag's in the River", 'Cancer Man', 'Gray Matter', "Crazy Handful of Nothin'", 'A No-Rough-Stuff-Type Deal'], 48) }, { number: 2, name: 'Season 2', episodeCount: 13 }, { number: 3, name: 'Season 3', episodeCount: 13 }, { number: 4, name: 'Season 4', episodeCount: 13 }, { number: 5, name: 'Season 5', episodeCount: 16 }] }),
  S(66732, 'tv', 'Stranger Things', 2016, 51, ['Drama', 'Sci-Fi', 'Mystery'], 8.6, '/49WJfeN0moxb9IPfGn8AIqMGskD.jpg', null, 'b9EkMc79ZSU', '#b02a2a',
    'When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces and one strange little girl.',
    ['binge', 'nostalgic', 'scary', 'friends', 'crowd-pleaser'],
    { seasonsCount: 5, cast: [['Millie Bobby Brown', 'Eleven'], ['Winona Ryder', 'Joyce Byers'], ['David Harbour', 'Jim Hopper'], ['Finn Wolfhard', 'Mike Wheeler'], ['Gaten Matarazzo', 'Dustin Henderson']], crew: [['The Duffer Brothers', 'Creators']], providers: ['Netflix'],
      seasons: [{ number: 1, name: 'Season 1', episodeCount: 8, episodes: ep(['Chapter One: The Vanishing of Will Byers', 'Chapter Two: The Weirdo on Maple Street', 'Chapter Three: Holly, Jolly', 'Chapter Four: The Body', 'Chapter Five: The Flea and the Acrobat', 'Chapter Six: The Monster', 'Chapter Seven: The Bathtub', 'Chapter Eight: The Upside Down'], 50) }, { number: 2, name: 'Season 2', episodeCount: 9 }, { number: 3, name: 'Season 3', episodeCount: 8 }, { number: 4, name: 'Season 4', episodeCount: 9 }, { number: 5, name: 'Season 5', episodeCount: 8 }] }),
  S(100088, 'tv', 'The Last of Us', 2023, 55, ['Drama', 'Sci-Fi', 'Action'], 8.6, '/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg', null, 'uLtkt8BonwM', '#6b7d4f',
    'Twenty years after modern civilization collapses, hardened survivor Joel is hired to smuggle 14-year-old Ellie out of a quarantine zone.',
    ['binge', 'emotional', 'post-apocalyptic', 'intense'],
    { seasonsCount: 2, cast: [['Pedro Pascal', 'Joel Miller'], ['Bella Ramsey', 'Ellie'], ['Gabriel Luna', 'Tommy']], crew: [['Craig Mazin', 'Creator'], ['Neil Druckmann', 'Creator']], providers: ['Max', 'Showmax'],
      seasons: [{ number: 1, name: 'Season 1', episodeCount: 9, episodes: ep(["When You're Lost in the Darkness", 'Infected', 'Long, Long Time', 'Please Hold to My Hand', 'Endure and Survive', 'Kin', 'Left Behind', 'When We Are in Need', 'Look for the Light'], 55) }, { number: 2, name: 'Season 2', episodeCount: 7 }] }),
  S(95396, 'tv', 'Severance', 2022, 50, ['Drama', 'Mystery', 'Sci-Fi'], 8.4, '/lFf6LLrQjYldcZItzOkGmMMigP7.jpg', null, 'xEQP4VVuyrY', '#3a7ca5',
    'Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives.',
    ['mind-bending', 'binge', 'mystery', 'workplace', 'cerebral'],
    { seasonsCount: 2, cast: [['Adam Scott', 'Mark Scout'], ['Britt Lower', 'Helly R.'], ['Zach Cherry', 'Dylan George'], ['John Turturro', 'Irving Bailiff'], ['Patricia Arquette', 'Harmony Cobel']], crew: [['Dan Erickson', 'Creator'], ['Ben Stiller', 'Director']], providers: ['Apple TV+'],
      seasons: [{ number: 1, name: 'Season 1', episodeCount: 9, episodes: ep(['Good News About Hell', 'Half Loop', 'In Perpetuity', 'The You You Are', 'The Grim Barbarity of Optics and Design', 'Hide and Seek', 'Defiant Jazz', "What's for Dinner?", 'The We We Are'], 52) }, { number: 2, name: 'Season 2', episodeCount: 10 }] }),
  S(70523, 'tv', 'Dark', 2017, 55, ['Drama', 'Mystery', 'Sci-Fi'], 8.4, '/apbrbWs8M9lyOpJYU5WXrpFbk1Z.jpg', null, 'rrwycJ08PSA', '#3f5a4a',
    'A missing child sets four families on a frantic hunt for answers as they unearth a mind-bending mystery spanning three generations.',
    ['mind-bending', 'time', 'binge', 'dark', 'international'],
    { seasonsCount: 3, cast: [['Louis Hofmann', 'Jonas Kahnwald'], ['Lisa Vicari', 'Martha Nielsen'], ['Oliver Masucci', 'Ulrich Nielsen']], crew: [['Baran bo Odar', 'Creator'], ['Jantje Friese', 'Creator']], providers: ['Netflix'] }),
  S(126308, 'tv', 'Shōgun', 2024, 60, ['Drama', 'History', 'War'], 8.5, '/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg', null, null, '#9b3a2e',
    'In feudal Japan, Lord Yoshii Toranaga fights for his life as his enemies on the Council of Regents unite against him — and a mysterious European ship is found marooned nearby.',
    ['epic', 'history', 'awards', 'intrigue'],
    { seasonsCount: 1, cast: [['Hiroyuki Sanada', 'Yoshii Toranaga'], ['Cosmo Jarvis', 'John Blackthorne'], ['Anna Sawai', 'Toda Mariko']], crew: [['Rachel Kondo', 'Creator'], ['Justin Marks', 'Creator']], providers: ['Disney+'] }),
  S(94997, 'tv', 'House of the Dragon', 2022, 60, ['Drama', 'Fantasy', 'Action'], 8.3, '/z2yahl2uefxDCl0nogcRBstwruJ.jpg', null, 'DotnJ7tTA34', '#8a2c2c',
    'The Targaryen dynasty is at the absolute apex of its power — 172 years before the birth of Daenerys Targaryen.',
    ['epic', 'dragons', 'intrigue', 'binge'],
    { seasonsCount: 2, cast: [['Emma D\'Arcy', 'Rhaenyra Targaryen'], ['Matt Smith', 'Daemon Targaryen'], ['Olivia Cooke', 'Alicent Hightower'], ['Paddy Considine', 'Viserys I']], crew: [['Ryan Condal', 'Creator']], providers: ['Max', 'Showmax'] }),
  S(136315, 'tv', 'The Bear', 2022, 32, ['Comedy', 'Drama'], 8.2, '/sHFlbKS3WLqMnp9t2ghADIJFnuQ.jpg', null, 'y-cqqAJIXhs', '#3e6c8f',
    'A young chef from the fine-dining world returns to Chicago to run his family\'s sandwich shop.',
    ['binge', 'intense', 'food', 'short episodes', 'awards'],
    { seasonsCount: 4, cast: [['Jeremy Allen White', 'Carmen Berzatto'], ['Ebon Moss-Bachrach', 'Richie'], ['Ayo Edebiri', 'Sydney Adamu']], crew: [['Christopher Storer', 'Creator']], providers: ['Disney+'] }),
  S(94605, 'tv', 'Arcane', 2021, 40, ['Animation', 'Sci-Fi', 'Action'], 8.8, '/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg', null, 'fXmAurh012s', '#3b9bc4',
    'Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides of a war between magic technologies and clashing convictions.',
    ['stylish', 'binge', 'emotional', 'animation'],
    { seasonsCount: 2, cast: [['Hailee Steinfeld', 'Vi (voice)'], ['Ella Purnell', 'Jinx (voice)'], ['Kevin Alejandro', 'Jayce (voice)']], crew: [['Christian Linke', 'Creator'], ['Alex Yee', 'Creator']], providers: ['Netflix'] }),
  S(119051, 'tv', 'Wednesday', 2022, 50, ['Comedy', 'Mystery', 'Fantasy'], 8.4, '/9PFonBhy4cQy7Jz20NpMygczOkv.jpg', null, 'Di310WS8zLk', '#5d4b8c',
    'Wednesday Addams investigates a murder spree while making new friends — and foes — at Nevermore Academy.',
    ['binge', 'funny', 'mystery', 'friends', 'teen'],
    { seasonsCount: 2, cast: [['Jenna Ortega', 'Wednesday Addams'], ['Emma Myers', 'Enid Sinclair'], ['Gwendoline Christie', 'Larissa Weems']], crew: [['Alfred Gough', 'Creator'], ['Miles Millar', 'Creator'], ['Tim Burton', 'Director']], providers: ['Netflix'] }),
  S(1399, 'tv', 'Game of Thrones', 2011, 57, ['Drama', 'Fantasy', 'Action'], 8.5, '/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg', null, 'KPLWWIOCOOQ', '#4b5d6e',
    'Seven noble families fight for control of the mythical land of Westeros while an ancient enemy returns after being dormant for millennia.',
    ['epic', 'dragons', 'intrigue', 'binge', 'classic'],
    { seasonsCount: 8, cast: [['Emilia Clarke', 'Daenerys Targaryen'], ['Kit Harington', 'Jon Snow'], ['Peter Dinklage', 'Tyrion Lannister'], ['Lena Headey', 'Cersei Lannister']], crew: [['David Benioff', 'Creator'], ['D. B. Weiss', 'Creator']], providers: ['Max', 'Showmax'] }),
  S(93405, 'tv', 'Squid Game', 2021, 55, ['Drama', 'Thriller', 'Action'], 7.9, '/dDlEmu3EZ0Pgg93K2SVNLCjCSvE.jpg', null, 'oqxAJKy0ii4', '#d6336c',
    'Hundreds of cash-strapped players accept a strange invitation to compete in children\'s games — with deadly high stakes.',
    ['binge', 'tense', 'international', 'twist'],
    { seasonsCount: 3, cast: [['Lee Jung-jae', 'Seong Gi-hun'], ['Park Hae-soo', 'Cho Sang-woo'], ['Wi Ha-jun', 'Hwang Jun-ho'], ['Jung Ho-yeon', 'Kang Sae-byeok']], crew: [['Hwang Dong-hyuk', 'Creator']], providers: ['Netflix'] }),
  S(104157, 'tv', 'Blood & Water', 2020, 45, ['Drama', 'Mystery'], 7.3, null, null, null, '#1f7a8c',
    'After crossing paths at a party, a Cape Town teen sets out to prove whether a private-school swimming star is her sister who was abducted at birth.',
    ['african', 'binge', 'mystery', 'teen'],
    { seasonsCount: 4, cast: [['Ama Qamata', 'Puleng Khumalo'], ['Khosi Ngema', 'Fikile Bhele'], ['Gail Mabalane', 'Thandeka Khumalo']], crew: [['Nosipho Dumisa', 'Creator']], providers: ['Netflix'] }),
]

const LIVE_SEEDS: Seed[] = [
  S(487456, 'movie', 'Homecoming: A Film by Beyoncé', 2019, 137, ['Music', 'Documentary'], 8.0, null, null, null, '#d4a017',
    'An intimate look at Beyoncé\'s celebrated 2018 Coachella performance, from creative vision to cultural statement.',
    ['live', 'concert', 'music', 'party'], { providers: ['Netflix'] }),
  S(24226, 'movie', 'Stop Making Sense', 1984, 88, ['Music', 'Documentary'], 8.2, null, null, null, '#c0c0c0',
    'Talking Heads in concert at the Hollywood Pantages Theater, captured in one of the most celebrated concert films ever made.',
    ['live', 'concert', 'music', 'classic'], { providers: ['Max'] }),
  S(1160164, 'movie', 'Taylor Swift: The Eras Tour', 2023, 169, ['Music', 'Documentary'], 8.3, null, null, null, '#b583c9',
    'The cultural phenomenon continues on the big screen — the record-breaking concert tour, captured live.',
    ['live', 'concert', 'music', 'party', 'friends'], { providers: ['Disney+'] }),
  S(517814, 'movie', 'Rafiki', 2018, 83, ['Drama', 'Romance'], 6.8, null, null, null, '#e05a9b',
    'In Nairobi, two young women whose fathers are political rivals fall for each other — and must choose between happiness and safety.',
    ['african', 'kenyan', 'romance', 'regional'], { crew: [['Wanuri Kahiu', 'Director']], cast: [['Samantha Mugatsia', 'Kena'], ['Sheila Munyiva', 'Ziki']], providers: ['Showmax'] }),
  S(469019, 'movie', 'The Boy Who Harnessed the Wind', 2019, 113, ['Drama'], 7.4, null, null, null, '#c78a3b',
    'Against the odds, a 13-year-old boy in Malawi invents an unconventional way to save his family and village from famine.',
    ['african', 'inspiring', 'family', 'regional', 'feel-good'], { cast: [['Maxwell Simba', 'William Kamkwamba'], ['Chiwetel Ejiofor', 'Trywell Kamkwamba']], crew: [['Chiwetel Ejiofor', 'Director']], providers: ['Netflix'] }),
]

const FORMAT_BADGES = (s: Seed): Badge[] => {
  if ((s.year ?? 0) < 2012) return ['HDR']
  const b: Badge[] = ['4K', 'HDR']
  if ((s.tags ?? []).some((t) => ['spectacle', 'adrenaline', 'epic'].includes(t))) b.push('Dolby Atmos')
  if ((s.year ?? 0) >= 2020) b.push('Dolby Vision')
  return b
}

const toTitle = (s: Seed): Title => {
  const { cast: _c, crew: _cr, providers: _p, seasons: _s, ...rest } = s
  void _c; void _cr; void _p; void _s
  return { ...rest, badges: FORMAT_BADGES(s) }
}

const all = [...seeds, ...LIVE_SEEDS]
export const CATALOG: Title[] = all.map(toTitle)
const byId = new Map(all.map((s) => [`${s.type}:${s.id}`, s]))

export const findSeed = (type: MediaType, id: number) => byId.get(`${type}:${id}`)

const pick = (ids: number[], type?: MediaType) =>
  ids.map((id) => CATALOG.find((t) => t.id === id && (!type || t.type === type))).filter(Boolean) as Title[]

export const MOCK_ROWS = {
  trending: pick([693134, 100088, 872585, 95396, 603692, 66732, 569094, 126308, 361743, 136315]),
  topRated: [...CATALOG].filter((t) => t.type === 'movie' && !t.tags?.includes('live')).sort((a, b) => b.rating - a.rating).slice(0, 12),
  binge: CATALOG.filter((t) => t.type === 'tv').sort((a, b) => b.rating - a.rating),
  actionScifi: CATALOG.filter((t) => t.type === 'movie' && (t.genres.includes('Action') || t.genres.includes('Sci-Fi'))),
  regional: pick([724495, 284054, 104157, 517814, 469019, 579974]),
  live: CATALOG.filter((t) => t.tags?.includes('live')),
  mindBending: CATALOG.filter((t) => t.tags?.includes('mind-bending')),
}

export const mockDetail = (type: MediaType, id: number): TitleDetail | null => {
  const s = findSeed(type, id)
  if (!s) return null
  const base = toTitle(s)
  const people = (arr: [string, string][] | undefined): Person[] => (arr ?? []).map(([name, role]) => ({ name, role, profile: null }))
  const similar = CATALOG.filter((t) => t.id !== id)
    .map((t) => ({ t, score: t.genres.filter((g) => base.genres.includes(g)).length * 2 + (t.tags ?? []).filter((x) => base.tags?.includes(x)).length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((x) => x.t)
  return {
    ...base,
    cast: people(s.cast),
    crew: people(s.crew),
    videos: s.trailer ? [{ key: s.trailer, name: `${s.title} — Official Trailer`, type: 'Trailer' }] : [],
    similar,
    providers: (s.providers ?? []).map((name) => ({ name, kind: 'stream' as const })),
    providersLink: null,
    seasons: s.seasons ?? (s.seasonsCount ? Array.from({ length: s.seasonsCount }, (_, i) => ({ number: i + 1, name: `Season ${i + 1}`, episodeCount: 0 })) : undefined),
  }
}
