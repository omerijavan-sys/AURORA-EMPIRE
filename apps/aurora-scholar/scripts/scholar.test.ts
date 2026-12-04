import assert from 'node:assert/strict';
import katex from 'katex';
import { QUESTIONS, TREE, BY_ID } from '../src/data';
import { FORMULAS, searchFormulas } from '../src/data/formulas';
import { buildSession, effectiveScore, formatSpan, review, statsBySubtopic, DAY, MIN, heatColor, streak, dayKey } from '../src/utils/srs';
import type { CardState } from '../src/utils/srs';
import { checkAnswer, parseAnswer } from '../src/utils/answer';
import * as pom from '../src/utils/pomodoro';
import { askTutor, aiReady, buildUserPrompt, DEFAULT_AI } from '../src/services/aiTutor';

// ---- question bank integrity
const ids = new Set<string>();
for (const q of QUESTIONS) {
  assert.ok(!ids.has(q.id), `duplicate id ${q.id}`);
  ids.add(q.id);
  assert.equal(q.steps.length, 4, q.id);
  assert.match(q.steps[0].title, /Identify Given Values & SI Units/);
  assert.match(q.steps[1].title, /Core Formula/);
  assert.match(q.steps[2].title, /Substitution & Algebra/);
  assert.match(q.steps[3].title, /Final Answer with Units/);
  assert.ok(Number.isFinite(q.value), q.id);
  assert.ok(q.prompt.length > 20 && q.answer.length > 0);
  // every math fragment must render without a KaTeX error
  const frags = [q.prompt, ...q.steps.map((s) => s.body)].flatMap((t) => [...t.matchAll(/\$([^$]+)\$/g)].map((m) => m[1]));
  for (const tex of [...frags, q.answer]) katex.renderToString(tex, { throwOnError: true, strict: 'error' as never });
  assert.ok(!/<<|>>/.test(JSON.stringify(q)), `unfilled template in ${q.id}`);
}
for (const f of FORMULAS) katex.renderToString(f.tex, { throwOnError: true, strict: 'ignore' });
assert.ok(QUESTIONS.length >= 50, 'enough questions');
assert.ok(FORMULAS.length >= 90);
assert.deepEqual(new Set(TREE.map((t) => t.topic)), new Set(['Mechanics', 'Electromagnetism', 'Calculus', 'Stoichiometry']));

// spot-check final answers against independent calculations
const v = (id: string) => BY_ID[id].value;
assert.equal(v('phy-01'), 20);
assert.equal(v('phy-02'), 45);
assert.equal(v('phy-04'), 20);
assert.equal(v('phy-07'), 8960);
assert.equal(v('phy-08'), 1200);
assert.ok(Math.abs(v('phy-12') - 250) < 1e-9);
assert.equal(v('mat-01'), 83);
assert.equal(v('mat-06'), 5);
assert.ok(Math.abs(v('mat-14') - (32 * Math.PI) / 5) < 1e-4);
assert.ok(Math.abs(v('che-03') - 1.204e23) < 1e19);
assert.ok(Math.abs(v('che-07') - 67.857) < 0.01);
assert.equal(v('che-08'), 2.4);

// ---- answer parsing
assert.equal(parseAnswer('20 m/s'), 20);
assert.equal(parseAnswer('1.2e23'), 1.2e23);
assert.equal(parseAnswer('1.204 × 10^23'), 1.204e23);
assert.equal(parseAnswer('−7'), -7);
assert.equal(parseAnswer('1/4'), 0.25);
assert.equal(parseAnswer('abc'), null);
assert.equal(checkAnswer('8960 N', 8960), true);
assert.equal(checkAnswer('8800', 8960), false);
assert.equal(checkAnswer('', 5), null);

// ---- SRS
const t0 = 1_800_000_000_000;
let c = review(undefined, 2, t0);
assert.equal(c.interval, 1);
c = review(c, 2, t0 + DAY);
assert.equal(c.interval, 3);
c = review(c, 2, t0 + 4 * DAY);
assert.equal(c.interval, Math.round(3 * c.ease));
const black = review(c, 0, t0 + 10 * DAY);
assert.equal(black.due, t0 + 10 * DAY + 10 * MIN);
assert.equal(black.reps, 0);
assert.ok(black.ease < c.ease && black.ease >= 1.3);
assert.equal(review(undefined, 3, t0).interval, 4);
assert.ok(review(undefined, 3, t0).score === 100 && review(undefined, 0, t0).score === 0);
assert.ok(effectiveScore(c, c.due + 20 * DAY) < c.score, 'overdue decay');
assert.equal(formatSpan(10 * MIN), '10 min');
assert.equal(formatSpan(DAY), '1 day');
assert.equal(formatSpan(3 * DAY), '3 days');

// ---- session building: due first, weak subtopics prioritised, no duplicates, interleaved
{
  const cards: Record<string, CardState> = {};
  const weak = QUESTIONS.filter((q) => q.subtopic === 'Linear motion');
  for (const q of weak) cards[q.id] = { ...review(undefined, 0, t0 - 3 * DAY), due: t0 - DAY };
  const strong = QUESTIONS.filter((q) => q.subtopic === 'Differentiation');
  for (const q of strong) cards[q.id] = { ...review(undefined, 3, t0), due: t0 + 30 * DAY };
  const s = buildSession(QUESTIONS, cards, t0, { size: 10 });
  assert.equal(new Set(s).size, s.length);
  assert.equal(s.length, 10);
  for (const q of weak) assert.ok(s.includes(q.id), 'due weak card included');
  assert.ok(!s.some((id) => BY_ID[id].subtopic === 'Differentiation'), 'mastered, not-due cards are left alone');
  for (let i = 1; i < s.length; i++) {
    const a = BY_ID[s[i - 1]];
    const b = BY_ID[s[i]];
    if (new Set(s.map((id) => BY_ID[id].subtopic)).size > 2) assert.ok(a.subtopic !== b.subtopic || a.subtopic === 'Linear motion', 'interleaved');
  }
  const focus = buildSession(QUESTIONS, cards, t0, { subtopicKey: 'chemistry/Stoichiometry/Gas volumes', size: 10 });
  assert.equal(focus.length, 3);
  const stats = statsBySubtopic(QUESTIONS, cards, t0);
  assert.equal(stats.get('physics/Mechanics/Linear motion')!.due, 4);
  assert.ok(stats.get('mathematics/Calculus/Differentiation')!.readiness >= 99);
  assert.equal(stats.get('chemistry/Stoichiometry/Gas volumes')!.seen, 0);
  assert.notEqual(heatColor(stats.get('mathematics/Calculus/Differentiation')!).bg, heatColor(stats.get('chemistry/Stoichiometry/Gas volumes')!).bg);
}
// brand-new student: a session spans several subtopics
{
  const s = buildSession(QUESTIONS, {}, t0, { size: 10 });
  assert.equal(s.length, 10);
  assert.ok(new Set(s.map((id) => BY_ID[id].subtopic)).size >= 6);
}
assert.equal(streak([dayKey(t0), dayKey(t0 - DAY), dayKey(t0 - 2 * DAY), dayKey(t0 - 5 * DAY)], t0), 3);
assert.equal(streak([dayKey(t0 - DAY)], t0), 1);
assert.equal(streak([], t0), 0);

// ---- pomodoro
{
  let s = pom.initialPom(25);
  assert.equal(pom.mmss(pom.remainingMs(s, 0)), '25:00');
  s = pom.start(s, 1000);
  assert.equal(pom.mmss(pom.remainingMs(s, 1000 + 60_000)), '24:00');
  s = pom.pause(s, 1000 + 60_000);
  assert.equal(pom.mmss(pom.remainingMs(s, 9e9)), '24:00');
  s = pom.start(s, 5000);
  const early = pom.tick(s, 5000 + 23 * 60_000);
  assert.equal(early.finished, null);
  const done = pom.tick(s, 5000 + 24 * 60_000);
  assert.equal(done.finished, 'focus');
  assert.equal(done.state.mode, 'break');
  assert.equal(pom.mmss(pom.remainingMs(done.state, 0)), '05:00');
  assert.equal(done.state.running, false);
  assert.equal(pom.mmss(pom.remainingMs(pom.setFocusMinutes(s, 45), 0)), '45:00');
}

// ---- formula search
assert.ok(searchFormulas(FORMULAS, 'g = 9.81').length >= 1 || searchFormulas(FORMULAS, 'gravity').length >= 1);
assert.ok(searchFormulas(FORMULAS, 'ohm').some((f) => f.name.includes('Ohm')));
assert.ok(searchFormulas(FORMULAS, 'speed of light').some((f) => f.tex.includes('3.0')));
assert.ok(searchFormulas(FORMULAS, 'avogadro').length >= 1);
assert.equal(searchFormulas(FORMULAS, 'zzzzqq').length, 0);

// ---- AI hook: no key, no call; formats a request, parses both response styles, surfaces errors
(async () => {
  assert.equal(aiReady(DEFAULT_AI), false);
  await assert.rejects(() => askTutor(DEFAULT_AI, QUESTIONS[0], { mode: 'breakdown' }), /not set up/);
  const cfg = { enabled: true, style: 'openai' as const, endpoint: 'https://example.test/v1/chat/completions', model: 'm', apiKey: 'k' };
  assert.equal(aiReady({ ...cfg, endpoint: 'http://insecure.test' }), false, 'https only');
  let seen: { url: string; headers: Record<string, string>; body: { messages: { role: string; content: string }[] } } | null = null;
  const ok = (async (url: string, init: RequestInit) => {
    seen = { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Step 1 ...' } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await askTutor(cfg, QUESTIONS[0], { mode: 'breakdown', fetchImpl: ok }), 'Step 1 ...');
  assert.ok(seen!.headers.authorization === 'Bearer k' && seen!.body.messages[1].content.includes(QUESTIONS[0].prompt));
  const anth = (async (_u: string, init: RequestInit) => {
    assert.ok((init.headers as Record<string, string>)['x-api-key'] === 'k');
    return new Response(JSON.stringify({ content: [{ type: 'text', text: 'Hello' }] }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await askTutor({ ...cfg, style: 'anthropic' }, QUESTIONS[0], { mode: 'similar', fetchImpl: anth }), 'Hello');
  const bad = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(() => askTutor(cfg, QUESTIONS[0], { mode: 'explain', fetchImpl: bad }), /rejected the key/);
  const down = (async () => { throw new TypeError('net'); }) as unknown as typeof fetch;
  await assert.rejects(() => askTutor(cfg, QUESTIONS[0], { mode: 'explain', fetchImpl: down }), /Could not reach/);
  assert.ok(buildUserPrompt(QUESTIONS[0], 'explain', 'why?').endsWith('why?'));
  console.log(`scholar tests passed: ${QUESTIONS.length} questions, ${FORMULAS.length} formulas`);
})();
