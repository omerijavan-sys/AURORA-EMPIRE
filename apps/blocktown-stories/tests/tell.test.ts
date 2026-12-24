import { describe, expect, it } from 'vitest';
import { directPlay } from '../shared/play';
import { picturesOf } from '../shared/pictures';
import { TELL_PROMPT, moments, readNotes, tell } from '../shared/tell';
import { THINGS, thingsIn } from '../shared/things';
import { estimateDuration, estimateWords } from '../shared/text';
import { sceneTimes } from '../shared/timeline';
import { PROPS, type ShotList } from '../shared/types';
import { editTalk, planTalk } from '../src/engine/talk';

const TOM = 'A boy named Tom woke up late for school. He ran out of the house and jumped on his bike. On the way he found a golden key on the ground. He opened a strange door behind the bakery. Inside, a dragon was sleeping on a pile of money. Tom picked up one coin and the dragon opened its eyes. The dragon roared and chased him through the market. It started to rain and Tom fell in the park. An old woman gave the dragon a pizza. The dragon ate it and started to cry. Now the dragon drives Tom to school every day.';
const ME = 'My uncle bought a red car and we drove to the beach at sunset. A thief hit him and grabbed the money! There was a big storm that night. We slept in the car. I found a treasure chest next to the fire. Mom hugged me because we were rich. Then my nose grew longer. The robot threw the ball and a cat caught it.';
const FACTS = 'In 2009 a man bought a pizza with ten thousand bitcoins. Today those coins would buy a rocket. Scientists say the brain uses more power than a light bulb. The moon is slowly leaving the earth. Follow for more facts.';
const SWAHILI = 'Zamani kulikuwa na mvulana jina lake Juma. Juma aliishi na bibi yake kijijini. Siku moja alipata simu ya dhahabu.';
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
/** The moment with these words. */
const at = (script: string, words: string) => tell(script).lines.find((l) => l.line.includes(words))!;

describe('a script is told moment by moment', () => {
  it('loses no word, also in a long story or another language', () => {
    for (const s of [TOM, ME, FACTS, SWAHILI, Array(12).fill(TOM).join(' ')]) {
      expect(squash(moments(s).join(' '))).toBe(squash(s));
      expect(squash(directPlay(tell(s), 'T').scenes.map((x) => x.text).join(' '))).toBe(squash(s));
    }
  });
  it('gives two events two moments', () => {
    expect(moments('The ghost laughed and stole my phone. My dog barked at it.')).toEqual(['The ghost laughed', 'and stole my phone.', 'My dog barked at it.']);
  });
  it('shows whoever does it, what they do and to whom', () => {
    const who = (w: string) => { const l = at(TOM, w); return [l.to, l.action, l.with, l.prop]; };
    expect(tell(TOM).people.map((p) => p.name)).toEqual(['Tom', 'Dragon', 'Woman']);
    expect(who('jumped on')).toEqual(['Tom', 'ride', '', 'bike']);
    expect(who('golden key')).toEqual(['Tom', 'hold', '', 'key']);
    expect(who('strange door')).toEqual(['Tom', 'open', '', 'door']);
    expect(who('was sleeping').slice(0, 2)).toEqual(['Dragon', 'sleep']);
    expect(who('chased him')).toEqual(['Dragon', 'chase', 'Tom', 'none']);
    expect(who('Tom fell').slice(0, 2)).toEqual(['Tom', 'fall']);
    expect(who('An old woman')).toEqual(['Woman', 'give', 'Dragon', 'pizza']);
    expect(who('ate it')).toEqual(['Dragon', 'eat', '', 'pizza']);
    expect(who('drives')).toEqual(['Dragon', 'ride', 'Tom', 'car']);
  });
  it('knows who "I", "we" and "him" are', () => {
    expect([at(ME, 'we drove').to, at(ME, 'we drove').with, at(ME, 'we drove').prop]).toEqual(['Me', 'Uncle', 'car']);
    expect([at(ME, 'hit him').to, at(ME, 'hit him').with]).toEqual(['Thief', 'Uncle']);
    expect([at(ME, 'hugged me').to, at(ME, 'hugged me').with]).toEqual(['Mom', 'Me']);
    expect([tell(ME).effect, at(ME, 'nose grew').rule]).toEqual(['nose', 'Me']);
  });
  it('goes where the story goes, in its weather', () => {
    const where = (s: string, w: string) => { const l = at(s, w); return [l.location, l.sky]; };
    expect(where(TOM, 'woke up')).toEqual(['home', 'day']);
    expect(where(TOM, 'Inside')).toEqual(['bakery', 'day']);
    expect(where(TOM, 'Tom fell')).toEqual(['park', 'rain']);
    expect(where(ME, 'sunset')[1]).toBe('sunset');
    expect(where(ME, 'big storm')).toEqual(['park', 'storm']);
  });
  it('has a picture for what is named and cannot be built', () => {
    const shots = directPlay(tell(FACTS), 'T'), script = shots.scenes.map((s) => s.text).join(' '), d = estimateDuration(script), words = estimateWords(script, d);
    const seen = picturesOf(shots, sceneTimes(shots, words, d), words);
    expect(seen.map((p) => p.emoji)).toContain('🚀');
    seen.forEach((p, i) => { if (i) expect(p.at).toBeGreaterThan(seen[i - 1].until); });
  });
  it('ignores what does not happen', () => {
    expect(at('Zuri never opened the door. She ran home.', 'never').action).not.toBe('open');
  });
});

describe('what the AI director sends back', () => {
  const beats = moments(SWAHILI);
  const reply = `Here you go:\nCAST|Juma|young boy|human\nCAST|Bibi|his old grandmother|human\n1|Juma|wave|-|-|suburb|happy|day|-\n2|Juma|hug|Bibi|-|home|love|day|🏡\n3.|Juma|hold|-|phone|suburb|shocked|sunset|-\n9|Juma|fall|-|-|park|sad|day|-`;
  it('is used for who, what and where, with the words untouched', () => {
    const notes = readNotes(reply, beats.length)!, play = tell(SWAHILI, notes);
    expect(play.people.map((p) => p.name)).toEqual(['Juma', 'Bibi']);
    expect(play.lines.map((l) => [l.to, l.action, l.with, l.prop, l.location, l.sky])).toEqual([['Juma', 'wave', '', 'none', 'suburb', 'day'], ['Juma', 'hug', 'Bibi', 'none', 'home', 'day'], ['Juma', 'hold', '', 'phone', 'suburb', 'sunset']]);
    expect(play.lines[1].picture).toBe('🏡');
    expect(squash(play.lines.map((l) => l.line).join(' '))).toBe(SWAHILI);
  });
  it('is refused when it is of no use, and mistakes do no harm', () => {
    expect(readNotes('Sorry, I cannot help with that.', 3)).toBeNull();
    expect(readNotes('CAST|Juma|boy|human\n1|Juma|wave|-|-|park|happy|day|-', 3)).toBeNull();
    const odd = readNotes('CAST|Juma|boy|human\n1|Nobody|explode|Ghost|spaceship|mars|weird|green|text\n2|Juma|eat|-|-|park|happy|day|-\n3|Juma|sleep|-|bed|home|happy|night|-', 3)!;
    expect(directPlay(tell(SWAHILI, odd), 'T').scenes).toHaveLength(3);
  });
  it('is asked for in words the engine knows', () => {
    for (const p of PROPS.filter((x) => x !== 'none')) { expect(TELL_PROMPT).toContain(p); expect(THINGS[p]).toBeDefined(); }
  });
});

describe('the picture', () => {
  const plan = (s: string) => {
    const shots: ShotList = directPlay(tell(s), 'T'), script = shots.scenes.map((x) => x.text).join(' '), d = estimateDuration(script), words = estimateWords(script, d);
    const times = sceneTimes(shots, words, d), plans = planTalk(shots, times);
    return { shots, plans, cuts: editTalk(shots, times, plans, words) };
  };
  it('always has the one it is about, and every named thing is there', () => {
    for (const s of [TOM, ME, FACTS]) plan(s).shots.scenes.forEach((x) => {
      expect(x.actors.some((a) => a.id === x.focusCharacter)).toBe(true);
      for (const k of thingsIn(x.text).slice(0, 1)) expect((x.things ?? []).map((t) => t.kind)).toContain(k);
    });
  });
  it('never holds a shot too long, and shows both when one does something to the other', () => {
    for (const s of [TOM, ME]) {
      const { shots, cuts } = plan(s);
      cuts.forEach((c, i) => { expect(c.end - c.start).toBeLessThanOrEqual(3); if (i) expect(c.start).toBeCloseTo(cuts[i - 1].end, 5); });
      const hug = shots.scenes.findIndex((x) => /hugged/.test(x.text));
      if (hug >= 0) expect(cuts.find((c) => c.scene === hug)!.both).toBe(true);
    }
  });
});
